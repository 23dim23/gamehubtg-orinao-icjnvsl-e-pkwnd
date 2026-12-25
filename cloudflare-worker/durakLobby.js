/**
 * Cloudflare Durable Object: сервер-авторитетные PvP-комнаты «Дурак Онлайн».
 *
 * Хранит колоду, руки обоих игроков и историю стола исключительно на сервере.
 * Каждый игрок получает персональный snapshot — чужие карты и порядок колоды
 * никогда не отправляются клиенту.
 *
 * Использует SQLite-backed Durable Object (new_sqlite_classes в wrangler.jsonc),
 * который работает на бесплатном тарифе Cloudflare Workers.
 */

const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS = [6, 7, 8, 9, 10, 11, 12, 13, 14];
const SUIT_SYMBOLS = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' };
const RANK_LABELS = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'В', 12: 'Д', 13: 'К', 14: 'Т' };
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOM_AGE_MS = 2 * 60 * 60 * 1000;

function formatCard(card) {
  return `${RANK_LABELS[card.rank] || card.rank}${SUIT_SYMBOLS[card.suit] || ''}`;
}

function createShuffledDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${suit}_${rank}`, suit, rank });
    }
  }
  const rand = new Uint32Array(deck.length);
  crypto.getRandomValues(rand);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = rand[i] % (i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

function canBeat(attackCard, defenseCard, trumpSuit) {
  if (defenseCard.suit === attackCard.suit) {
    return defenseCard.rank > attackCard.rank;
  }
  return defenseCard.suit === trumpSuit && attackCard.suit !== trumpSuit;
}

function getTableRanks(table) {
  const ranks = new Set();
  for (const pair of table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

function getUndefended(table) {
  return table.filter((pair) => pair.defense === null);
}

function getMaxBoutCards(firstBitoDone, defenderMaxCards) {
  return Math.max(0, Math.min(firstBitoDone ? 6 : 5, defenderMaxCards));
}

function generateRoomCode(existingRooms) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!existingRooms.has(code)) return code;
  }
  return `D${Date.now().toString(36).slice(-5).toUpperCase()}`;
}

function sanitizeName(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 32);
  return trimmed || fallback;
}

function pickFirstAttacker(hand0, hand1, trumpSuit) {
  const lowestTrump = (hand) => {
    const trumps = hand.filter((c) => c.suit === trumpSuit).sort((a, b) => a.rank - b.rank);
    return trumps.length > 0 ? trumps[0].rank : 99;
  };
  const t0 = lowestTrump(hand0);
  const t1 = lowestTrump(hand1);
  if (t0 < t1) return 0;
  if (t1 < t0) return 1;
  return 0;
}

function refillHands(deck, attackerHand, defenderHand) {
  const nextDeck = [...deck];
  const nextAttacker = [...attackerHand];
  const nextDefender = [...defenderHand];
  while (nextAttacker.length < 6 && nextDeck.length > 0) {
    nextAttacker.push(nextDeck.shift());
  }
  while (nextDefender.length < 6 && nextDeck.length > 0) {
    nextDefender.push(nextDeck.shift());
  }
  return { deck: nextDeck, attackerHand: nextAttacker, defenderHand: nextDefender };
}

function evaluateGameEnd(deckLen, hand0Len, hand1Len) {
  if (deckLen > 0) return { finished: false, winnerSeat: null, loserSeat: null, draw: false };
  if (hand0Len === 0 && hand1Len === 0) {
    return { finished: true, winnerSeat: null, loserSeat: null, draw: true };
  }
  if (hand0Len === 0) {
    return { finished: true, winnerSeat: 0, loserSeat: 1, draw: false };
  }
  if (hand1Len === 0) {
    return { finished: true, winnerSeat: 1, loserSeat: 0, draw: false };
  }
  return { finished: false, winnerSeat: null, loserSeat: null, draw: false };
}

export class DurakLobby {
  constructor(state) {
    this.state = state;
    this.rooms = new Map();
    this.socketMeta = new Map();
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    this.cleanupStaleRooms();

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    this.socketMeta.set(server, { roomCode: null, seat: -1 });

    server.addEventListener('message', (evt) => {
      this.handleMessage(server, evt.data);
    });

    const handleDisconnect = () => {
      this.handleLeave(server, true);
      this.socketMeta.delete(server);
    };
    server.addEventListener('close', handleDisconnect);
    server.addEventListener('error', handleDisconnect);

    return new Response(null, { status: 101, webSocket: client });
  }

  cleanupStaleRooms() {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.updatedAt > MAX_ROOM_AGE_MS) {
        this.rooms.delete(code);
      }
    }
  }

  safeSend(ws, payload) {
    try {
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify(payload));
      }
    } catch {
      // Socket already closed
    }
  }

  buildSnapshotForSeat(room, seat) {
    const otherSeat = seat === 0 ? 1 : 0;
    const me = room.seats[seat];
    const other = room.seats[otherSeat];
    const myHand = room.hands[seat] || [];
    const otherHand = room.hands[otherSeat] || [];

    let outcome = null;
    let loser = null;
    if (room.phase === 'finished') {
      if (room.draw) {
        outcome = 'draw';
        loser = null;
      } else if (room.winnerSeat === seat) {
        outcome = 'win';
        loser = 'opponent';
      } else {
        outcome = 'loss';
        loser = 'player';
      }
    }

    return {
      matchId: me?.matchId || room.roomCode,
      mode: 'pvp',
      roomCode: room.roomCode,
      stakeCoins: room.stakeCoins,
      potCoins: room.stakeCoins * 2,
      trumpSuit: room.trumpSuit,
      trumpCard: room.trumpCard,
      deckCount: room.deck.length,
      discardCount: room.discard.length,
      boutNumber: room.boutNumber,
      firstBitoDone: room.firstBitoDone,
      attacker: room.attackerSeat === seat ? 'player' : 'opponent',
      phase: room.phase,
      table: room.table,
      playerHand: myHand,
      opponentCardCount: otherHand.length,
      opponentName: other?.name || 'Соперник',
      defenderMaxCards: room.defenderMaxCards,
      outcome,
      loser,
      lastActionText: room.lastActionTextBySeat[seat] || room.lastActionText || '',
      turnStartedAt: room.turnStartedAt,
      isBusy: false,
    };
  }

  broadcastRoomState(room, eventName) {
    for (const seat of [0, 1]) {
      const seatInfo = room.seats[seat];
      if (!seatInfo?.socket) continue;
      this.safeSend(seatInfo.socket, {
        type: 'room_state',
        snapshot: this.buildSnapshotForSeat(room, seat),
        event: eventName,
      });
    }
  }

  startMatch(room) {
    const deck = createShuffledDeck();
    const trumpCard = deck[deck.length - 1];
    const trumpSuit = trumpCard.suit;
    const hand0 = deck.splice(0, 6);
    const hand1 = deck.splice(0, 6);
    const firstAttacker = pickFirstAttacker(hand0, hand1, trumpSuit);

    room.deck = deck;
    room.trumpCard = trumpCard;
    room.trumpSuit = trumpSuit;
    room.discard = [];
    room.table = [];
    room.hands = [hand0, hand1];
    room.attackerSeat = firstAttacker;
    room.phase = 'attack';
    room.boutNumber = 1;
    room.firstBitoDone = false;
    room.defenderMaxCards = room.hands[firstAttacker === 0 ? 1 : 0].length;
    room.winnerSeat = null;
    room.loserSeat = null;
    room.draw = false;
    room.turnStartedAt = Date.now();
    room.updatedAt = Date.now();
    room.lastActionTextBySeat = [
      firstAttacker === 0 ? 'Ваш первый ход' : `Ход ${room.seats[1].name}`,
      firstAttacker === 1 ? 'Ваш первый ход' : `Ход ${room.seats[0].name}`,
    ];

    this.broadcastRoomState(room, 'match_started');
  }

  handleMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      this.safeSend(ws, { type: 'match_error', reason: 'Некорректный формат сообщения' });
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      case 'create_room':
        this.handleCreateRoom(ws, msg);
        break;
      case 'join_room':
        this.handleJoinRoom(ws, msg);
        break;
      case 'quick_match':
        this.handleQuickMatch(ws, msg);
        break;
      case 'player_move':
        this.handleMove(ws, msg);
        break;
      case 'leave_room':
        this.handleLeave(ws, false);
        break;
      default:
        break;
    }
  }

  handleCreateRoom(ws, msg, isPublic = false) {
    this.handleLeave(ws, false);
    const stake = Number.isSafeInteger(Number(msg.stakeCoins))
      ? Math.max(0, Math.min(1000, Math.floor(Number(msg.stakeCoins))))
      : 0;
    const playerName = sanitizeName(msg.playerName, 'Игрок 1');
    const matchId = typeof msg.matchId === 'string' && msg.matchId.trim() ? msg.matchId.trim().slice(0, 80) : null;
    const code = generateRoomCode(this.rooms);

    const room = {
      roomCode: code,
      stakeCoins: stake,
      isPublic,
      seats: [
        { socket: ws, name: playerName, matchId },
        null,
      ],
      deck: [],
      trumpCard: null,
      trumpSuit: 'spades',
      discard: [],
      table: [],
      hands: [[], []],
      attackerSeat: 0,
      phase: 'waiting',
      boutNumber: 1,
      firstBitoDone: false,
      defenderMaxCards: 6,
      winnerSeat: null,
      loserSeat: null,
      draw: false,
      lastActionText: '',
      lastActionTextBySeat: ['', ''],
      turnStartedAt: Date.now(),
      updatedAt: Date.now(),
    };

    this.rooms.set(code, room);
    this.socketMeta.set(ws, { roomCode: code, seat: 0 });
    this.safeSend(ws, { type: 'room_created', roomCode: code });
  }

  handleJoinRoom(ws, msg) {
    const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
    if (!code) {
      this.safeSend(ws, { type: 'match_error', reason: 'Укажите код комнаты' });
      return;
    }
    const room = this.rooms.get(code);
    if (!room) {
      this.safeSend(ws, { type: 'match_error', reason: `Комната ${code} не найдена` });
      return;
    }
    if (room.seats[0]?.socket === ws) {
      this.safeSend(ws, { type: 'match_error', reason: 'Вы уже создали эту комнату — ждите соперника' });
      return;
    }
    if (room.seats[1] !== null && room.phase !== 'waiting') {
      this.safeSend(ws, { type: 'match_error', reason: 'В этой комнате уже идёт матч' });
      return;
    }
    const stake = Number.isSafeInteger(Number(msg.stakeCoins))
      ? Math.max(0, Math.min(1000, Math.floor(Number(msg.stakeCoins))))
      : room.stakeCoins;
    if (stake !== room.stakeCoins) {
      this.safeSend(ws, {
        type: 'match_error',
        reason: `Ставка в комнате ${code}: ${room.stakeCoins} монет`,
      });
      return;
    }

    this.handleLeave(ws, false);
    const playerName = sanitizeName(msg.playerName, 'Игрок 2');
    const matchId = typeof msg.matchId === 'string' && msg.matchId.trim() ? msg.matchId.trim().slice(0, 80) : null;
    room.seats[1] = { socket: ws, name: playerName, matchId };
    this.socketMeta.set(ws, { roomCode: code, seat: 1 });
    this.startMatch(room);
  }

  handleQuickMatch(ws, msg) {
    const stake = Number.isSafeInteger(Number(msg.stakeCoins))
      ? Math.max(0, Math.min(1000, Math.floor(Number(msg.stakeCoins))))
      : 0;
    for (const room of this.rooms.values()) {
      if (room.phase === 'waiting' && room.isPublic && room.stakeCoins === stake && room.seats[0]?.socket !== ws) {
        this.handleJoinRoom(ws, { ...msg, roomCode: room.roomCode, stakeCoins: stake });
        return;
      }
    }
    this.handleCreateRoom(ws, { ...msg, stakeCoins: stake }, true);
  }

  handleMove(ws, msg) {
    const meta = this.socketMeta.get(ws);
    if (!meta || !meta.roomCode || (meta.seat !== 0 && meta.seat !== 1)) {
      this.safeSend(ws, { type: 'move_rejected', reason: 'Вы не находитесь в комнате' });
      return;
    }
    const room = this.rooms.get(meta.roomCode);
    if (!room || room.phase === 'waiting' || room.phase === 'finished') {
      this.safeSend(ws, { type: 'move_rejected', reason: 'Матч не активен' });
      return;
    }

    const seat = meta.seat;
    const otherSeat = seat === 0 ? 1 : 0;
    const action = msg.action;
    if (!action || typeof action !== 'object') {
      this.safeSend(ws, { type: 'move_rejected', reason: 'Некорректное действие' });
      return;
    }

    const isAttacker = room.attackerSeat === seat;
    const myHand = room.hands[seat];
    const maxCards = getMaxBoutCards(room.firstBitoDone, room.defenderMaxCards);

    if (action.type === 'attack' || action.type === 'throw_in') {
      if (!isAttacker) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Сейчас не ваш ход в атаке' });
        return;
      }
      if (room.phase !== 'attack' && room.phase !== 'defend' && room.phase !== 'throw_in_after_take') {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Сейчас нельзя подкидывать' });
        return;
      }
      if (room.table.length >= maxCards) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Достигнут лимит карт на столе' });
        return;
      }
      const idx = myHand.findIndex((c) => c.id === action.cardId);
      if (idx === -1) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Карта не найдена в руке' });
        return;
      }
      const card = myHand[idx];
      if (room.table.length > 0 && !getTableRanks(room.table).has(card.rank)) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Можно подкидывать только карты того же номинала' });
        return;
      }

      const isOpening = room.table.length === 0;
      myHand.splice(idx, 1);
      room.table.push({ attack: card, defense: null });
      room.phase = room.phase === 'throw_in_after_take' ? 'throw_in_after_take' : 'defend';
      const label = formatCard(card);
      room.lastActionTextBySeat = [
        seat === 0
          ? (isOpening ? `Вы пошли с ${label}` : `Вы подкинули ${label}`)
          : (isOpening ? `Соперник пошёл с ${label}` : `Соперник подкинул ${label}`),
        seat === 1
          ? (isOpening ? `Вы пошли с ${label}` : `Вы подкинули ${label}`)
          : (isOpening ? `Соперник пошёл с ${label}` : `Соперник подкинул ${label}`),
      ];
      room.turnStartedAt = Date.now();
      room.updatedAt = Date.now();
      this.broadcastRoomState(room, isOpening ? 'attack' : 'throw_in');
      return;
    }

    if (action.type === 'defend') {
      if (isAttacker) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Атакующий не может отбиваться' });
        return;
      }
      if (room.phase !== 'defend') {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Сейчас не фаза защиты' });
        return;
      }
      const idx = myHand.findIndex((c) => c.id === action.cardId);
      if (idx === -1) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Карта не найдена в руке' });
        return;
      }
      const card = myHand[idx];
      const slotIdx = room.table.findIndex((p) => p.attack.id === action.targetAttackId && p.defense === null);
      if (slotIdx === -1) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Эта карта уже отбита' });
        return;
      }
      if (!canBeat(room.table[slotIdx].attack, card, room.trumpSuit)) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Эта карта не бьёт выбранную' });
        return;
      }

      myHand.splice(idx, 1);
      room.table[slotIdx].defense = card;
      const allDefended = room.table.every((p) => p.defense !== null);
      room.phase = allDefended ? 'attack' : 'defend';
      const label = formatCard(card);
      room.lastActionTextBySeat = [
        seat === 0 ? `Вы отбились ${label}` : `Соперник отбился ${label}`,
        seat === 1 ? `Вы отбились ${label}` : `Соперник отбился ${label}`,
      ];
      room.turnStartedAt = Date.now();
      room.updatedAt = Date.now();
      this.broadcastRoomState(room, 'defend');
      return;
    }

    if (action.type === 'take') {
      if (isAttacker || room.phase !== 'defend') {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Сейчас нельзя взять карты' });
        return;
      }
      if (getUndefended(room.table).length === 0) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Нет неотбитых карт' });
        return;
      }
      const attackerHand = room.hands[room.attackerSeat];
      const ranks = getTableRanks(room.table);
      const canThrowMore =
        attackerHand.length > 0 &&
        room.table.length < maxCards &&
        attackerHand.some((c) => ranks.has(c.rank));

      if (canThrowMore) {
        room.phase = 'throw_in_after_take';
        room.lastActionTextBySeat = [
          seat === 0 ? 'Вы берёте карты — соперник может подкинуть' : 'Соперник берёт — можете подкинуть ещё',
          seat === 1 ? 'Вы берёте карты — соперник может подкинуть' : 'Соперник берёт — можете подкинуть ещё',
        ];
        room.turnStartedAt = Date.now();
        room.updatedAt = Date.now();
        this.broadcastRoomState(room, 'take');
      } else {
        this.resolveTake(room, seat);
      }
      return;
    }

    if (action.type === 'finish_throw_in') {
      if (!isAttacker || room.phase !== 'throw_in_after_take') {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Сейчас нельзя завершить подкидывание' });
        return;
      }
      this.resolveTake(room, otherSeat);
      return;
    }

    if (action.type === 'bito') {
      const canBito =
        isAttacker &&
        room.phase === 'attack' &&
        room.table.length > 0 &&
        room.table.every((p) => p.defense !== null);
      if (!canBito) {
        this.safeSend(ws, { type: 'move_rejected', reason: 'Нельзя объявить «Бито»' });
        return;
      }
      this.resolveBito(room);
      return;
    }

    this.safeSend(ws, { type: 'move_rejected', reason: 'Неизвестный тип хода' });
  }

  resolveTake(room, takerSeat) {
    const attackerSeat = room.attackerSeat;
    const takenCards = [];
    for (const pair of room.table) {
      takenCards.push(pair.attack);
      if (pair.defense) takenCards.push(pair.defense);
    }
    const nextTakerHand = [...room.hands[takerSeat], ...takenCards];
    const refilled = refillHands(room.deck, room.hands[attackerSeat], nextTakerHand);
    room.deck = refilled.deck;
    room.hands[attackerSeat] = refilled.attackerHand;
    room.hands[takerSeat] = refilled.defenderHand;
    room.table = [];
    room.boutNumber += 1;
    room.attackerSeat = attackerSeat; // Defender took, so same attacker goes again
    room.defenderMaxCards = room.hands[takerSeat].length;
    room.turnStartedAt = Date.now();
    room.updatedAt = Date.now();

    const end = evaluateGameEnd(room.deck.length, room.hands[0].length, room.hands[1].length);
    if (end.finished) {
      room.phase = 'finished';
      room.winnerSeat = end.winnerSeat;
      room.loserSeat = end.loserSeat;
      room.draw = end.draw;
    } else {
      room.phase = 'attack';
    }
    room.lastActionTextBySeat = [
      takerSeat === 0 ? 'Вы взяли карты со стола' : 'Соперник забрал карты',
      takerSeat === 1 ? 'Вы взяли карты со стола' : 'Соперник забрал карты',
    ];
    this.broadcastRoomState(room, 'finish_throw_in');
  }

  resolveBito(room) {
    const attackerSeat = room.attackerSeat;
    const defenderSeat = attackerSeat === 0 ? 1 : 0;
    for (const pair of room.table) {
      room.discard.push(pair.attack);
      if (pair.defense) room.discard.push(pair.defense);
    }
    const refilled = refillHands(room.deck, room.hands[attackerSeat], room.hands[defenderSeat]);
    room.deck = refilled.deck;
    room.hands[attackerSeat] = refilled.attackerHand;
    room.hands[defenderSeat] = refilled.defenderHand;
    room.table = [];
    room.firstBitoDone = true;
    room.boutNumber += 1;
    room.attackerSeat = defenderSeat; // Successful defense flips turn
    room.defenderMaxCards = room.hands[attackerSeat].length;
    room.turnStartedAt = Date.now();
    room.updatedAt = Date.now();

    const end = evaluateGameEnd(room.deck.length, room.hands[0].length, room.hands[1].length);
    if (end.finished) {
      room.phase = 'finished';
      room.winnerSeat = end.winnerSeat;
      room.loserSeat = end.loserSeat;
      room.draw = end.draw;
    } else {
      room.phase = 'attack';
    }
    room.lastActionTextBySeat = ['Бито! Карты ушли в отбой', 'Бито! Карты ушли в отбой'];
    this.broadcastRoomState(room, 'bito');
  }

  handleLeave(ws, isDisconnect) {
    const meta = this.socketMeta.get(ws);
    if (!meta || !meta.roomCode) return;
    const room = this.rooms.get(meta.roomCode);
    const seat = meta.seat;
    meta.roomCode = null;
    meta.seat = -1;
    if (!room) return;

    const otherSeat = seat === 0 ? 1 : 0;
    const otherInfo = room.seats[otherSeat];

    if (room.phase === 'waiting') {
      this.rooms.delete(room.roomCode);
      return;
    }

    if (room.phase !== 'finished' && otherInfo?.socket) {
      room.phase = 'finished';
      room.winnerSeat = otherSeat;
      room.loserSeat = seat;
      room.draw = false;
      room.lastActionTextBySeat[otherSeat] = isDisconnect
        ? 'Соперник отключился — победа за вами!'
        : 'Соперник покинул стол — победа за вами!';
      this.safeSend(otherInfo.socket, { type: 'opponent_left' });
      this.safeSend(otherInfo.socket, {
        type: 'room_state',
        snapshot: this.buildSnapshotForSeat(room, otherSeat),
        event: 'opponent_left',
      });
    }

    room.seats[seat] = null;
    if (!room.seats[0] && !room.seats[1]) {
      this.rooms.delete(room.roomCode);
    }
  }
}
