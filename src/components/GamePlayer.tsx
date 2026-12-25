import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Pause,
  Play,
  Radio,
  ShieldAlert,
  ShoppingCart,
  Terminal,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  AchievementRecord,
  BridgeEventLog,
  GameRecord,
  GameSession,
  SessionFinishResult,
  ShopItem,
  UserProfile,
} from '../types';
import { apiService } from '../services/api';
import { GameBridgeController, PROTOCOL_VERSION } from '../services/gameBridge';
import { GameCover } from './GameCover';
import {
  hapticImpact,
  hapticNotification,
  setClosingConfirmation,
  setVerticalSwipesEnabled,
} from '../services/telegram';
import { soundFx } from '../services/sound';

interface GamePlayerProps {
  game: GameRecord;
  user: UserProfile;
  equippedSkins: string[];
  soundEnabled: boolean;
  pendingPurchaseOutcome: {
    seq: number;
    granted: boolean;
    itemId: string;
    reason?: string;
  } | null;
  onToggleSound: () => void;
  onRequestExit: (hasActiveSession: boolean) => void;
  onRequestPurchase: (item: ShopItem, context: string) => void;
  onAchievementUnlocked: (achievement: AchievementRecord) => void;
  onSessionFinished: (result: SessionFinishResult) => void;
  onUserSync: (user: UserProfile) => void;
  isOverlayPaused: boolean;
}

export function GamePlayer({
  game,
  user,
  equippedSkins,
  soundEnabled,
  pendingPurchaseOutcome,
  onToggleSound,
  onRequestExit,
  onRequestPurchase,
  onAchievementUnlocked,
  onSessionFinished,
  onUserSync,
  isOverlayPaused,
}: GamePlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<GameBridgeController | null>(null);

  const hasExternalUrl = Boolean(game.entry_url && game.entry_url.trim().length > 0);
  const [mode, setMode] = useState<'demo' | 'iframe'>(hasExternalUrl ? 'iframe' : 'demo');
  const [session, setSession] = useState<GameSession>(() => apiService.startSession(game.game_id));
  const [bridgeReady, setBridgeReady] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [heartbeats, setHeartbeats] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [logsOpen, setLogsOpen] = useState(true);
  const [liveInspectorOpen, setLiveInspectorOpen] = useState(false);
  const [logs, setLogs] = useState<BridgeEventLog[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [sessionClosed, setSessionClosed] = useState(false);

  const sessionRef = useRef(session);
  const soundRef = useRef(soundEnabled);
  const userRef = useRef(user);
  const equippedRef = useRef(equippedSkins);
  const sessionClosedRef = useRef(sessionClosed);
  const activeMatchRef = useRef<{ matchId: string; stakeCoins: number } | null>(null);

  sessionRef.current = session;
  soundRef.current = soundEnabled;
  userRef.current = user;
  equippedRef.current = equippedSkins;
  sessionClosedRef.current = sessionClosed;

  const appendLog = useCallback((entry: BridgeEventLog) => {
    setLogs((prev) => [entry, ...prev].slice(0, 28));
  }, []);

  const finishFromBridge = useCallback(
    (payload: { sessionToken: string; score: number; result: 'win' | 'loss' | 'abort'; durationSec: number; telemetry?: Record<string, unknown> }) => {
      const outcome = apiService.finishSession(payload.sessionToken || sessionRef.current.session_token, payload);
      setSessionClosed(true);
      onUserSync(outcome.user);
      if (outcome.accepted) {
        hapticNotification(payload.result === 'win' ? 'success' : 'warning');
        if (payload.result === 'win') soundFx.win();
      } else {
        hapticNotification('error');
        soundFx.error();
      }
      onSessionFinished(outcome);
    },
    [onSessionFinished, onUserSync],
  );

  // Initialize bridge controller once per GamePlayer mount
  useEffect(() => {
    let cancelled = false;
    const MAX_SAVE_BYTES = 16384;
    const textEncoder = new TextEncoder();
    const initialSavePromise = apiService.fetchGameSaveForInit(game.game_id);

    const resolveInitialSave = async (): Promise<Record<string, unknown> | null> => {
      const timeout = new Promise<Record<string, unknown> | null>((resolve) => {
        window.setTimeout(() => resolve(apiService.getGameSave(game.game_id)), 1500);
      });
      return Promise.race([initialSavePromise, timeout]);
    };

    const controller = new GameBridgeController({
      onLog: appendLog,
      onGameReady: (msg) => {
        setBridgeReady(true);
        setLastError(null);
        resolveInitialSave()
          .then((savedState) => {
            if (cancelled) return;
            controller.sendToGame(
              'GAME_INIT',
              {
                sessionToken: sessionRef.current.session_token,
                gameId: game.game_id,
                user: {
                  id: userRef.current.id,
                  username: userRef.current.username,
                  avatarUrl: userRef.current.avatar_url,
                  equippedSkins: equippedRef.current,
                  coins: userRef.current.coins,
                },
                locale: 'ru',
                soundEnabled: soundRef.current,
                theme: 'dark',
                gameState: savedState,
              },
              msg.requestId,
            );
          })
          .catch(() => {
            if (cancelled) return;
            controller.sendToGame(
              'GAME_INIT',
              {
                sessionToken: sessionRef.current.session_token,
                gameId: game.game_id,
                user: {
                  id: userRef.current.id,
                  username: userRef.current.username,
                  avatarUrl: userRef.current.avatar_url,
                  equippedSkins: equippedRef.current,
                  coins: userRef.current.coins,
                },
                locale: 'ru',
                soundEnabled: soundRef.current,
                theme: 'dark',
                gameState: null,
              },
              msg.requestId,
            );
          });
      },
      onGameHeartbeat: () => {
        const res = apiService.sendHeartbeat(sessionRef.current.session_token);
        if (res.ok) {
          setHeartbeats(res.heartbeatCount);
        }
      },
      onGameFinish: (msg) => {
        const pendingMatch = activeMatchRef.current;
        if (pendingMatch) {
          activeMatchRef.current = null;
          const rawOutcome = msg.payload.telemetry?.outcome;
          const outcome: 'win' | 'loss' | 'draw' =
            rawOutcome === 'win' || rawOutcome === 'draw' || rawOutcome === 'loss'
              ? rawOutcome
              : msg.payload.result === 'win'
                ? 'win'
                : msg.payload.result === 'abort'
                  ? 'draw'
                  : 'loss';
          apiService
            .settleMatchStake({
              matchId: pendingMatch.matchId,
              gameId: game.game_id,
              stakeCoins: pendingMatch.stakeCoins,
              outcome,
            })
            .then((settled) => {
              if (cancelled) return;
              onUserSync(apiService.getProfile());
              if (settled.ok) {
                controller.sendToGame(
                  'MATCH_SETTLED',
                  {
                    matchId: settled.matchId,
                    outcome: settled.outcome,
                    payoutCoins: settled.payoutCoins,
                    newBalance: settled.newBalance,
                  },
                  msg.requestId,
                );
              }
            })
            .catch(() => {});
        }
        finishFromBridge({
          sessionToken: msg.payload.sessionToken || sessionRef.current.session_token,
          score: msg.payload.score,
          result: msg.payload.result,
          durationSec: msg.payload.durationSec,
          telemetry: msg.payload.telemetry,
        });
      },
      onRequestPurchase: (msg) => {
        const itemId = msg.payload.itemId;
        const item = apiService.getItemById(itemId);
        if (item) {
          onRequestPurchase(item, msg.payload.context || `Запрос из игры «${game.title}»`);
        } else {
          controller.sendToGame('PURCHASE_FAILED', {
            itemId,
            reason: 'Товар не найден в каталоге хаба',
          });
          setLastError(`Товар "${itemId}" не найден`);
        }
      },
      onUnlockAchievement: (msg) => {
        const achId = msg.payload.achievementId;
        const res = apiService.unlockAchievement(achId, game.game_id);
        if (res.unlocked && res.achievement) {
          onUserSync(res.user);
          onAchievementUnlocked(res.achievement);
          hapticNotification('success');
          soundFx.win();
          controller.sendToGame('ACHIEVEMENT_UNLOCKED', {
            achievementId: res.achievement.achievement_id,
            title: res.achievement.title,
            rewardCoins: res.achievement.reward_coins,
            rewardXp: res.achievement.reward_xp,
          });
        } else if (res.alreadyUnlocked) {
          controller.sendToGame('ACHIEVEMENT_UNLOCKED', {
            achievementId: achId,
            alreadyUnlocked: true,
          });
        } else if (res.error) {
          setLastError(res.error);
        }
      },
      onSaveGameState: (msg) => {
        const state = msg.payload?.state;
        if (!state || typeof state !== 'object' || Array.isArray(state)) {
          controller.sendToGame(
            'GAME_STATE_ERROR',
            { reason: 'state должен быть JSON-объектом' },
            msg.requestId,
          );
          return;
        }
        let serialized: string;
        try {
          serialized = JSON.stringify(state);
        } catch {
          controller.sendToGame(
            'GAME_STATE_ERROR',
            { reason: 'Не удалось сериализовать state' },
            msg.requestId,
          );
          return;
        }
        if (textEncoder.encode(serialized).byteLength > MAX_SAVE_BYTES) {
          controller.sendToGame(
            'GAME_STATE_ERROR',
            { reason: 'Размер state превышает 16 КБ' },
            msg.requestId,
          );
          return;
        }
        apiService
          .saveGameState(game.game_id, state)
          .then((res) => {
            if (cancelled) return;
            if (res.ok) {
              controller.sendToGame(
                'GAME_STATE_SAVED',
                { ok: true, updatedAt: res.updatedAt, synced: res.synced },
                msg.requestId,
              );
            } else {
              controller.sendToGame(
                'GAME_STATE_ERROR',
                { reason: res.error || 'Не удалось сохранить в облако' },
                msg.requestId,
              );
            }
          })
          .catch(() => {
            if (cancelled) return;
            controller.sendToGame(
              'GAME_STATE_ERROR',
              { reason: 'Ошибка сети при сохранении' },
              msg.requestId,
            );
          });
      },
      onMatchLockStake: (msg) => {
        const stakeCoins = Math.round(Number(msg.payload?.stakeCoins) || 0);
        const mode = msg.payload?.mode === 'pvp' ? 'pvp' : 'bot';
        const roomCode = typeof msg.payload?.roomCode === 'string' ? msg.payload.roomCode : undefined;
        apiService
          .lockMatchStake({ gameId: game.game_id, stakeCoins, mode, roomCode })
          .then((res) => {
            if (cancelled) return;
            if (res.ok && res.matchId) {
              activeMatchRef.current = {
                matchId: res.matchId,
                stakeCoins: res.stakeCoins ?? stakeCoins,
              };
              onUserSync(apiService.getProfile());
              controller.sendToGame(
                'STAKE_LOCKED',
                {
                  matchId: res.matchId,
                  stakeCoins: res.stakeCoins ?? stakeCoins,
                  potCoins: res.potCoins ?? stakeCoins * 2,
                  newBalance: res.newBalance ?? userRef.current.coins,
                },
                msg.requestId,
              );
            } else {
              controller.sendToGame(
                'STAKE_REJECTED',
                { reason: res.error || 'Недостаточно монет для ставки' },
                msg.requestId,
              );
            }
          })
          .catch(() => {
            if (cancelled) return;
            controller.sendToGame(
              'STAKE_REJECTED',
              { reason: 'Ошибка сети при блокировке ставки' },
              msg.requestId,
            );
          });
      },
      onGameError: (msg) => {
        const message = msg.payload.message || 'Неизвестная ошибка игрового клиента';
        setLastError(message);
        hapticNotification('error');
        soundFx.error();
      },
    });

    bridgeRef.current = controller;
    controller.attachIframe(iframeRef.current, game.entry_url || undefined);

    return () => {
      cancelled = true;
      controller.detach();
      bridgeRef.current = null;
    };
  }, [appendLog, finishFromBridge, game.entry_url, game.game_id, game.title, onAchievementUnlocked, onRequestPurchase, onUserSync]);

  // Keep Telegram Mini App firmly locked against accidental pull-to-close during gameplay
  useEffect(() => {
    setVerticalSwipesEnabled(false);
    setClosingConfirmation(true);
    return () => {
      setClosingConfirmation(false);
      setVerticalSwipesEnabled(false);
    };
  }, []);

  // Re-attach iframe ref whenever mode switches
  useEffect(() => {
    bridgeRef.current?.attachIframe(iframeRef.current, game.entry_url || undefined);
  }, [mode, game.entry_url]);

  // Broadcast AUDIO_TOGGLE when hub sound setting changes
  const firstSoundRender = useRef(true);
  useEffect(() => {
    if (firstSoundRender.current) {
      firstSoundRender.current = false;
      return;
    }
    bridgeRef.current?.sendToGame('AUDIO_TOGGLE', { soundEnabled });
  }, [soundEnabled]);

  // Broadcast HUB_PAUSE / HUB_RESUME when modal overlay opens or closes
  const prevOverlayPaused = useRef(isOverlayPaused);
  useEffect(() => {
    if (prevOverlayPaused.current === isOverlayPaused) return;
    prevOverlayPaused.current = isOverlayPaused;
    if (sessionClosedRef.current) return;

    if (isOverlayPaused) {
      setIsPaused(true);
      bridgeRef.current?.sendToGame('HUB_PAUSE', { reason: 'hub_modal' });
    } else {
      setIsPaused(false);
      bridgeRef.current?.sendToGame('HUB_RESUME', { reason: 'hub_modal_closed' });
    }
  }, [isOverlayPaused]);

  // Deliver PURCHASE_GRANTED / PURCHASE_FAILED back into the game bridge
  const handledSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!pendingPurchaseOutcome || pendingPurchaseOutcome.seq === handledSeqRef.current) return;
    handledSeqRef.current = pendingPurchaseOutcome.seq;

    if (pendingPurchaseOutcome.granted) {
      bridgeRef.current?.sendToGame('PURCHASE_GRANTED', {
        itemId: pendingPurchaseOutcome.itemId,
        grantedAt: new Date().toISOString(),
      });
    } else {
      bridgeRef.current?.sendToGame('PURCHASE_FAILED', {
        itemId: pendingPurchaseOutcome.itemId,
        reason: pendingPurchaseOutcome.reason || 'cancelled',
      });
    }
  }, [pendingPurchaseOutcome]);

  // Elapsed session timer
  useEffect(() => {
    if (isPaused || sessionClosed) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPaused, sessionClosed]);

  // Keep real online player count accurate (fallback heartbeat + clean exit)
  useEffect(() => {
    const token = session.session_token;
    const hbTimer = window.setInterval(() => {
      if (!sessionClosedRef.current) {
        apiService.sendHeartbeat(token);
      }
    }, 30000);
    return () => {
      window.clearInterval(hbTimer);
      if (!sessionClosedRef.current) {
        apiService.leaveSession(token);
      }
    };
  }, [session.session_token]);

  // Demo Harness actions
  const handleSimReady = () => {
    hapticImpact('light');
    soundFx.tap();
    bridgeRef.current?.simulateIncomingFromGame('GAME_READY', {
      gameId: game.game_id,
      version: game.version,
      capabilities: ['pause', 'audio', 'purchase'],
    });
  };

  const handleSimHeartbeat = () => {
    hapticImpact('light');
    soundFx.tap();
    bridgeRef.current?.simulateIncomingFromGame('GAME_HEARTBEAT', {
      sessionToken: session.session_token,
      elapsedSec,
      fps: 60,
    });
  };

  const handleSimWin = () => {
    hapticImpact('medium');
    // Compute a realistic winning duration & score safely under max_score_per_sec
    const realisticDuration = Math.max(elapsedSec, 18);
    const score = game.game_id === 'neighbor' ? 1480 + Math.floor(Math.random() * 420) : 1024;
    bridgeRef.current?.simulateIncomingFromGame('GAME_FINISH', {
      sessionToken: session.session_token,
      score,
      result: 'win',
      durationSec: realisticDuration,
      telemetry: {
        moves: game.game_id === 'g2048' ? 84 : 16,
        comboPeak: 4,
        cheatFlag: false,
      },
    });
  };

  const handleSimLoss = () => {
    hapticImpact('light');
    const realisticDuration = Math.max(elapsedSec, 12);
    const score = game.game_id === 'neighbor' ? 320 : 256;
    bridgeRef.current?.simulateIncomingFromGame('GAME_FINISH', {
      sessionToken: session.session_token,
      score,
      result: 'loss',
      durationSec: realisticDuration,
      telemetry: { reason: 'spotted_by_neighbor', cheatFlag: false },
    });
  };

  const handleSimCheat = () => {
    hapticImpact('heavy');
    const absurdScore = Math.round(game.max_score_per_sec * Math.max(elapsedSec, 2) * 8.5);
    bridgeRef.current?.simulateIncomingFromGame('GAME_FINISH', {
      sessionToken: session.session_token,
      score: Math.max(absurdScore, 99999),
      result: 'win',
      durationSec: Math.max(elapsedSec, 2),
      telemetry: { injectedScore: true, cheatFlag: true },
    });
  };

  const handleSimPurchase = () => {
    hapticImpact('light');
    soundFx.tap();
    const itemId = game.game_id === 'neighbor' ? 'cons_prank_kit' : 'cons_coin_x2';
    bridgeRef.current?.simulateIncomingFromGame('REQUEST_PURCHASE', {
      itemId,
      context: `Внутриигровой магазин · ${game.title}`,
    });
  };

  const handleSimError = () => {
    hapticImpact('medium');
    bridgeRef.current?.simulateIncomingFromGame('GAME_ERROR', {
      code: 'AUDIO_CONTEXT_LOCKED',
      message: 'Тестовая ошибка: WebAudio заблокирован браузером до жеста',
    });
  };

  const handleSimAchievement = () => {
    hapticImpact('light');
    soundFx.tap();
    const achId = game.game_id === 'g2048' ? 'g2048_gold_tile' : 'neighbor_first_prank';
    bridgeRef.current?.simulateIncomingFromGame('UNLOCK_ACHIEVEMENT', {
      achievementId: achId,
    });
  };

  const handleRestartSession = () => {
    hapticImpact('medium');
    soundFx.tap();
    const fresh = apiService.startSession(game.game_id);
    setSession(fresh);
    setElapsedSec(0);
    setHeartbeats(0);
    setBridgeReady(false);
    setSessionClosed(false);
    setLastError(null);
    setIsPaused(false);
    appendLog({
      id: `sys_${Date.now()}`,
      direction: 'HUB→GAME',
      type: 'NEW_SESSION',
      message: { sessionToken: fresh.session_token, gameId: game.game_id },
      timestamp: new Date().toLocaleTimeString('ru-RU', { hour12: false }),
      status: 'ok',
    });
  };

  const handleTogglePause = () => {
    const next = !isPaused;
    setIsPaused(next);
    hapticImpact('light');
    bridgeRef.current?.sendToGame(next ? 'HUB_PAUSE' : 'HUB_RESUME', {
      reason: 'user_toggle',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-[#07090E]/95 animate-fade-in overscroll-none">
      <div className="relative w-full max-w-[440px] h-full flex flex-col bg-[#0B0E14] border-x border-[rgba(0,210,255,0.12)] overflow-hidden overscroll-none">
        {/* Top Control Bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 h-[52px] bg-[#0B0E14] border-b border-[rgba(0,210,255,0.14)] pt-safe">
          <button
            type="button"
            onClick={() => onRequestExit(!sessionClosed)}
            className="flex items-center gap-1 h-9 px-2.5 rounded-lg text-[13px] font-medium text-[#F3F6FA] hover:bg-[#141923] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-[#00D2FF]" />
            <span>В хаб</span>
          </button>

          <div className="min-w-0 text-center flex-1 px-1">
            <div className="text-[13.5px] font-semibold text-[#F3F6FA] truncate">
              {game.title}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[10.5px] leading-none mt-0.5">
              <Radio
                className={`w-3 h-3 ${
                  mode === 'iframe' && hasExternalUrl ? 'text-[#22C55E]' : 'text-[#F5B942]'
                }`}
              />
              <span className={mode === 'iframe' && hasExternalUrl ? 'text-[#22C55E]' : 'text-[#F5B942]'}>
                {mode === 'iframe' && hasExternalUrl ? 'live' : 'demo'}
              </span>
              <span className="text-[#8A94A6]">·</span>
              <span className="text-[#8A94A6] font-mono tabular-nums">{PROTOCOL_VERSION}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {hasExternalUrl && (
              <button
                type="button"
                onClick={() => setLiveInspectorOpen((v) => !v)}
                className={`flex items-center justify-center w-9 h-9 rounded-lg border transition-colors ${
                  liveInspectorOpen
                    ? 'bg-[#00D2FF]/15 border-[#00D2FF]/50 text-[#00D2FF]'
                    : 'bg-[#141923] border-[rgba(0,210,255,0.14)] text-[#8A94A6]'
                }`}
                aria-label="Журнал HUB_BRIDGE_V1"
                title="Журнал HUB_BRIDGE_V1"
              >
                <Terminal className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleSound}
              className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#141923] border border-[rgba(0,210,255,0.14)] text-[#F3F6FA] hover:border-[#00D2FF]/45 transition-colors shrink-0"
              aria-label={soundEnabled ? 'Выключить звук' : 'Включить звук'}
              title={soundEnabled ? 'Выключить звук' : 'Включить звук'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#00D2FF]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#8A94A6]" />
              )}
            </button>
          </div>
        </div>

        {/* Main Viewport */}
        <div
          className={`relative flex-1 min-h-0 flex flex-col overscroll-none ${
            mode === 'iframe' && hasExternalUrl ? 'overflow-hidden touch-none' : 'overflow-y-auto'
          }`}
        >
          {mode === 'iframe' && hasExternalUrl ? (
            <>
              <iframe
                ref={iframeRef}
                src={game.entry_url}
                title={game.title}
                sandbox="allow-scripts allow-same-origin allow-forms"
                className="w-full h-full border-0 bg-[#0B0E14] touch-none overscroll-none"
              />
              {liveInspectorOpen && (
                <div className="absolute inset-x-2 bottom-2 max-h-[45%] rounded-2xl nexus-surface-glass border border-[#00D2FF]/35 flex flex-col overflow-hidden shadow-2xl">
                  <div className="flex items-center justify-between px-3 py-2 border-b border-white/[0.08]">
                    <span className="text-[11.5px] font-semibold text-[#F3F6FA]">
                      Live Bridge ({logs.length}) · {bridgeReady ? 'ready' : 'waiting'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMode('demo')}
                      className="text-[11px] font-medium text-[#00D2FF]"
                    >
                      Эмулятор
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06] p-2 space-y-1.5">
                    {logs.length === 0 ? (
                      <div className="text-[11px] text-[#8A94A6] text-center py-3">
                        Ожидание GAME_READY от {game.entry_url}
                      </div>
                    ) : (
                      logs.map((entry) => (
                        <div key={entry.id} className="pt-1.5 first:pt-0">
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className={entry.status === 'error' ? 'text-[#FCA5A5]' : 'text-[#00D2FF]'}>
                              {entry.direction} · {entry.type}
                            </span>
                            <span className="text-[#8A94A6]">{entry.timestamp}</span>
                          </div>
                          <pre className="text-[9.5px] font-mono text-[#8A94A6] whitespace-pre-wrap break-all">
                            {JSON.stringify(entry.message)}
                          </pre>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="p-3.5 space-y-3.5 pb-6">
              {/* Hidden placeholder iframe keeps architecture wired for live entry_url swap */}
              <iframe
                ref={iframeRef}
                title={`${game.title} Sandbox`}
                sandbox="allow-scripts allow-same-origin allow-forms"
                className="hidden"
              />

              {/* Compact Game Stage Banner */}
              <div className="relative rounded-2xl overflow-hidden nexus-card h-[142px]">
                <GameCover game={game} variant={game.hero_image ? 'hero' : 'card'} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/55 to-transparent" />
                <div className="absolute inset-x-3.5 bottom-3 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-[#00D2FF]">
                      Эмулятор сессии · v{game.version}
                    </div>
                    <div className="text-[16px] font-semibold text-[#F3F6FA] truncate mt-0.5">
                      {game.title}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    disabled={sessionClosed}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#141923]/90 border border-[rgba(0,210,255,0.28)] text-[12px] font-medium text-[#F3F6FA] disabled:opacity-45 shrink-0"
                  >
                    {isPaused ? <Play className="w-3.5 h-3.5 text-[#00D2FF]" /> : <Pause className="w-3.5 h-3.5 text-[#00D2FF]" />}
                    <span>{isPaused ? 'Пуск' : 'Пауза'}</span>
                  </button>
                </div>
              </div>

              {/* Session Telemetry Strip */}
              <div className="grid grid-cols-3 gap-2">
                <div className="nexus-card rounded-xl p-2.5">
                  <div className="text-[10.5px] text-[#8A94A6]">Время</div>
                  <div className="text-[15px] font-semibold font-mono tabular-nums text-[#F3F6FA] mt-0.5">
                    {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:{String(elapsedSec % 60).padStart(2, '0')}
                  </div>
                </div>
                <div className="nexus-card rounded-xl p-2.5">
                  <div className="text-[10.5px] text-[#8A94A6]">Heartbeat</div>
                  <div className="text-[15px] font-semibold font-mono tabular-nums text-[#00D2FF] mt-0.5">
                    {heartbeats}
                  </div>
                </div>
                <div className="nexus-card rounded-xl p-2.5">
                  <div className="text-[10.5px] text-[#8A94A6]">Лимит/сек</div>
                  <div className="text-[15px] font-semibold font-mono tabular-nums text-[#F5B942] mt-0.5">
                    {game.max_score_per_sec}
                  </div>
                </div>
              </div>

              {/* Token & Handshake State */}
              <div className="nexus-card rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-[#8A94A6]">Рукопожатие</span>
                  <span className={`font-medium flex items-center gap-1 ${bridgeReady ? 'text-[#22C55E]' : 'text-[#F5B942]'}`}>
                    {bridgeReady ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Cpu className="w-3.5 h-3.5" />}
                    {bridgeReady ? 'GAME_INIT отправлен' : 'Ожидание GAME_READY'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-[#8A94A6] shrink-0">Токен</span>
                  <span className="font-mono text-[#F3F6FA]/85 truncate max-w-[230px]">
                    {session.session_token}
                  </span>
                </div>
              </div>

              {lastError && (
                <div className="flex items-start gap-2 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-3 py-2.5 text-[12px] text-[#FCA5A5]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{lastError}</span>
                </div>
              )}

              {/* Interactive Protocol Test Harness */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold text-[#F3F6FA]">
                    Тест-стенд HUB_BRIDGE_V1
                  </h3>
                  {hasExternalUrl && (
                    <button
                      type="button"
                      onClick={() => setMode(mode === 'demo' ? 'iframe' : 'demo')}
                      className="text-[11.5px] font-medium text-[#00D2FF]"
                    >
                      {mode === 'demo' ? 'Открыть URL' : 'Открыть Demo'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSimReady}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-[#141923] border border-[rgba(0,210,255,0.28)] text-[12px] font-medium text-[#F3F6FA] hover:border-[#00D2FF]/60 active:scale-95 transition-all"
                  >
                    <Cpu className="w-4 h-4 text-[#00D2FF] shrink-0" />
                    <span className="truncate">GAME_READY</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSimHeartbeat}
                    disabled={sessionClosed}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-[#141923] border border-[rgba(0,210,255,0.22)] text-[12px] font-medium text-[#F3F6FA] hover:border-[#00D2FF]/50 active:scale-95 transition-all disabled:opacity-45"
                  >
                    <Activity className="w-4 h-4 text-[#60A5FA] shrink-0" />
                    <span className="truncate">HEARTBEAT</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSimWin}
                  disabled={sessionClosed}
                  className="w-full flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl nexus-btn-primary text-[13px] font-semibold disabled:opacity-45"
                >
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span>Завершить победу (+score)</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSimCheat}
                    disabled={sessionClosed}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded-xl bg-[#EF4444]/12 border border-[#EF4444]/35 text-[12px] font-medium text-[#FCA5A5] hover:bg-[#EF4444]/20 active:scale-95 transition-all disabled:opacity-45"
                  >
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span className="truncate">Симулировать чит</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSimPurchase}
                    className="flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded-xl bg-[#F5B942]/12 border border-[#F5B942]/35 text-[12px] font-medium text-[#FDE68A] hover:bg-[#F5B942]/20 active:scale-95 transition-all"
                  >
                    <ShoppingCart className="w-4 h-4 shrink-0" />
                    <span className="truncate">Запросить покупку</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSimLoss}
                    disabled={sessionClosed}
                    className="flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-[#141923] border border-white/10 text-[12px] font-medium text-[#8A94A6] hover:text-[#F3F6FA] active:scale-95 transition-all disabled:opacity-45"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Поражение</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSimError}
                    className="flex items-center justify-center gap-1.5 min-h-[42px] px-2.5 rounded-xl bg-[#141923] border border-white/10 text-[12px] font-medium text-[#8A94A6] hover:text-[#F3F6FA] active:scale-95 transition-all"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">GAME_ERROR</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleSimAchievement}
                  className="w-full flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl bg-[#00D2FF]/10 border border-[#00D2FF]/30 text-[12px] font-medium text-[#00D2FF] hover:bg-[#00D2FF]/16 active:scale-95 transition-all"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>Разблокировать достижение (UNLOCK_ACHIEVEMENT)</span>
                </button>

                {sessionClosed && (
                  <button
                    type="button"
                    onClick={handleRestartSession}
                    className="w-full min-h-[44px] rounded-xl bg-[#19202D] border border-[#00D2FF]/35 text-[13px] font-medium text-[#00D2FF] hover:bg-[#1E283A] transition-colors"
                  >
                    Начать новую тестовую сессию
                  </button>
                )}
              </div>

              {/* Live Protocol Log Inspector */}
              <div className="nexus-card rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setLogsOpen((v) => !v)}
                  className="w-full flex items-center justify-between px-3 py-2.5 text-[12px] font-medium text-[#F3F6FA] hover:bg-white/[0.03] transition-colors"
                >
                  <span>Журнал сообщений ({logs.length})</span>
                  {logsOpen ? <ChevronUp className="w-4 h-4 text-[#8A94A6]" /> : <ChevronDown className="w-4 h-4 text-[#8A94A6]" />}
                </button>
                {logsOpen && (
                  <div className="border-t border-white/[0.06] max-h-[210px] overflow-y-auto divide-y divide-white/[0.05]">
                    {logs.length === 0 ? (
                      <div className="p-3 text-[11.5px] text-[#8A94A6] text-center">
                        Нажмите «GAME_READY», чтобы увидеть обмен конвертами HUB_BRIDGE_V1
                      </div>
                    ) : (
                      logs.map((entry) => (
                        <div key={entry.id} className="px-3 py-2 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono">
                            <span
                              className={
                                entry.status === 'error'
                                  ? 'text-[#FCA5A5]'
                                  : entry.direction === 'HUB→GAME'
                                    ? 'text-[#00D2FF]'
                                    : 'text-[#F5B942]'
                              }
                            >
                              {entry.direction} · {entry.type}
                            </span>
                            <span className="text-[#8A94A6] tabular-nums">{entry.timestamp}</span>
                          </div>
                          <pre className="text-[10px] font-mono text-[#8A94A6] whitespace-pre-wrap break-all leading-relaxed">
                            {JSON.stringify(entry.message, null, 2)}
                          </pre>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
