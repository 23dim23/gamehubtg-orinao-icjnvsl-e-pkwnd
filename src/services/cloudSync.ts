import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { signInWithCustomToken, User } from 'firebase/auth';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { getTelegramAuthEndpoint } from '../config/hub';
import {
  EquippedMap,
  GameGenre,
  GameRecord,
  InventoryItem,
  LeaderboardEntry,
  LeaderboardScope,
  TransactionRecord,
  UnlockedAchievement,
  UserProfile,
} from '../types';
import { FRAME_CLASS_MAP } from '../data/shop';

const safeId = (val: string, fallback = 'default'): string => {
  const cleaned = val.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || fallback;
};

const safeUrl = (val?: string): string => {
  if (!val) return '';
  const trimmed = val.trim().slice(0, 512);
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://localhost') ||
    trimmed.startsWith('http://127.0.0.1') ||
    trimmed.startsWith('/src/assets/')
  ) {
    return trimmed;
  }
  return '';
};

const safeText = (val: string, max: number, fallback = 'Player'): string => {
  const trimmed = val.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, max);
};

export interface CloudHydrationSnapshot {
  profilePatch: Partial<UserProfile>;
  equipped: EquippedMap;
  daily: { current_day: number; last_claim_date: string | null };
  inventory: InventoryItem[];
  achievements: UnlockedAchievement[];
  transactions: TransactionRecord[];
  urlOverrides: Record<string, string>;
  customGames: GameRecord[];
}

function buildProfilePayload(
  uid: string,
  user: UserProfile,
  equipped: EquippedMap,
  daily: { current_day: number; last_claim_date: string | null },
  includeCreatedAt: boolean,
) {
  const base: Record<string, unknown> = {
    ownerUid: uid,
    telegramId: Math.max(0, Math.min(9999999999999, Math.round(user.id || 0))),
    firstName: safeText(user.first_name, 64, 'Игрок'),
    username: safeText(user.username, 64, 'player'),
    avatarUrl: safeUrl(user.avatar_url),
    coins: Math.max(0, Math.min(10000000, Math.round(user.coins))),
    stars: Math.max(0, Math.min(1000000, Math.round(user.stars))),
    level: Math.max(1, Math.min(500, Math.round(user.level))),
    xp: Math.max(0, Math.min(100000000, Math.round(user.stats.xp))),
    gamesPlayed: Math.max(0, Math.min(1000000, Math.round(user.stats.games_played))),
    gamesWon: Math.max(0, Math.min(1000000, Math.round(user.stats.games_won))),
    totalCoinsEarned: Math.max(0, Math.min(100000000, Math.round(user.stats.total_coins_earned))),
    streakDays: Math.max(0, Math.min(3650, Math.round(user.stats.streak_days))),
    referralsCount: Math.max(0, Math.min(100000, Math.round(user.stats.referrals_count))),
    referralCode: safeId(user.referral_code, 'ref_user'),
    bestNeighbor: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.neighbor || 0))),
    bestG2048: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.g2048 || 0))),
    soundEnabled: Boolean(user.settings.sound_enabled),
    hapticsEnabled: Boolean(user.settings.haptics_enabled),
    equippedFrame: safeId(equipped.hub_frame || 'frame_graphite', 'frame_graphite'),
    equippedNeighborSkin: safeId(equipped.neighbor_skin || 'skin_classic_sneak', 'skin_classic_sneak'),
    dailyCurrentDay: Math.max(1, Math.min(7, Math.round(daily.current_day || 1))),
    dailyLastClaimDate: (daily.last_claim_date || '').slice(0, 16),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

function buildLeaderboardPayload(
  uid: string,
  user: UserProfile,
  equipped: EquippedMap,
  includeCreatedAt: boolean,
) {
  const frameClass = FRAME_CLASS_MAP[equipped.hub_frame || 'frame_graphite'] || 'hub-frame-default';
  const base: Record<string, unknown> = {
    ownerUid: uid,
    visibility: 'public',
    displayName: safeText(user.first_name, 64, 'Игрок'),
    username: safeText(user.username, 64, 'player'),
    frameClass: safeId(frameClass, 'hub-frame-default'),
    xp: Math.max(0, Math.min(100000000, Math.round(user.stats.xp))),
    neighborBest: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.neighbor || 0))),
    g2048Best: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.g2048 || 0))),
    level: Math.max(1, Math.min(500, Math.round(user.level))),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) {
    base.createdAt = serverTimestamp();
  }
  return base;
}

export async function authenticateWithTelegramInitData(
  initData: string,
): Promise<{ user: User | null; status: 'authenticated' | 'endpoint_unavailable' | 'rejected' }> {
  const endpoint = getTelegramAuthEndpoint();
  if (!endpoint || !initData) {
    return { user: null, status: 'endpoint_unavailable' };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ initData }),
    });

    if (response.status === 404 || response.status === 405) {
      return { user: null, status: 'endpoint_unavailable' };
    }
    if (!response.ok) {
      return { user: null, status: 'rejected' };
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return { user: null, status: 'endpoint_unavailable' };
    }

    const payload = (await response.json()) as { customToken?: unknown };
    if (typeof payload.customToken !== 'string' || payload.customToken.length < 20) {
      return { user: null, status: 'rejected' };
    }

    const cred = await signInWithCustomToken(auth, payload.customToken);
    return { user: cred.user, status: 'authenticated' };
  } catch {
    return { user: null, status: 'endpoint_unavailable' };
  }
}

export async function hydrateOrBootstrapCloudProfile(
  uid: string,
  localUser: UserProfile,
  localEquipped: EquippedMap,
  localDaily: { current_day: number; last_claim_date: string | null },
  localInventory: InventoryItem[],
  localAchievements: UnlockedAchievement[],
): Promise<CloudHydrationSnapshot | null> {
  const userPath = `users/${uid}`;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));

    if (!userSnap.exists()) {
      // First sign-in: atomically bootstrap profile + leaderboard + starter inventory
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'users', uid),
        buildProfilePayload(uid, localUser, localEquipped, localDaily, true),
      );
      batch.set(
        doc(db, 'leaderboard', uid),
        buildLeaderboardPayload(uid, localUser, localEquipped, true),
      );
      for (const inv of localInventory.slice(0, 15)) {
        const cleanId = safeId(inv.item_id);
        batch.set(doc(db, 'users', uid, 'inventory', cleanId), {
          ownerUid: uid,
          itemId: cleanId,
          quantity: Math.max(0, Math.min(999, Math.round(inv.quantity))),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const ach of localAchievements.slice(0, 15)) {
        const cleanAchId = safeId(ach.achievement_id);
        batch.set(doc(db, 'users', uid, 'achievements', cleanAchId), {
          ownerUid: uid,
          achievementId: cleanAchId,
          sourceGameId: safeId(ach.source_game_id || 'hub', 'hub'),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return null;
    }

    const d = userSnap.data();

    const [invSnap, achSnap, txSnap, linksSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'inventory'), where('ownerUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'achievements'), where('ownerUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'transactions'), where('ownerUid', '==', uid), orderBy('createdAt', 'desc'), limit(25))),
      getDocs(query(collection(db, 'users', uid, 'gameLinks'), where('ownerUid', '==', uid), limit(30))),
    ]);

    const inventory: InventoryItem[] = invSnap.docs
      .map((s) => {
        const item = s.data();
        return {
          item_id: String(item.itemId || s.id),
          quantity: Number(item.quantity || 0),
          acquired_at: new Date().toISOString(),
        };
      })
      .filter((i) => i.quantity > 0);

    const achievements: UnlockedAchievement[] = achSnap.docs.map((s) => {
      const a = s.data();
      const ts = a.createdAt?.toDate ? a.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        achievement_id: String(a.achievementId || s.id),
        source_game_id: String(a.sourceGameId || 'hub'),
        unlocked_at: ts,
      };
    });

    const transactions: TransactionRecord[] = txSnap.docs.map((s) => {
      const t = s.data();
      const ts = t.createdAt?.toDate ? t.createdAt.toDate().toISOString() : new Date().toISOString();
      return {
        id: s.id,
        type: t.type,
        title: String(t.title || ''),
        amount_coins: Number(t.amountCoins || 0) || undefined,
        amount_stars: Number(t.amountStars || 0) || undefined,
        item_id: t.itemId ? String(t.itemId) : undefined,
        game_id: t.gameId ? String(t.gameId) : undefined,
        created_at: ts,
      };
    });

    const urlOverrides: Record<string, string> = {};
    const customGames: GameRecord[] = [];
    const genreLabels: Record<Exclude<GameGenre, 'all' | 'coming_soon'>, string> = {
      stealth: 'Стелс',
      puzzle: 'Головоломки',
      arcade: 'Аркады',
    };

    for (const s of linksSnap.docs) {
      const l = s.data();
      const gameId = String(l.gameId || s.id);
      const entryUrl = String(l.entryUrl || '');
      if (l.isCustom) {
        const g = (l.genre || 'arcade') as Exclude<GameGenre, 'all' | 'coming_soon'>;
        customGames.push({
          game_id: gameId,
          title: String(l.title || gameId),
          description: 'Внешняя игра, синхронизированная через Firebase.',
          genre: g,
          genre_label: genreLabels[g] || 'Аркады',
          entry_url: entryUrl,
          version: '1.0.0',
          is_featured: false,
          maintenance: false,
          max_score_per_sec: 150,
          online_count: 1,
          status: 'active',
          cover_variant: g === 'puzzle' ? 'orbit' : 'shadow',
          reward_per_100_score: 12,
        });
      } else if (entryUrl) {
        urlOverrides[gameId] = entryUrl;
      }
    }

    return {
      profilePatch: {
        first_name: String(d.firstName || localUser.first_name),
        username: String(d.username || localUser.username),
        avatar_url: String(d.avatarUrl || localUser.avatar_url),
        coins: Number(d.coins ?? localUser.coins),
        stars: Number(d.stars ?? localUser.stars),
        level: Number(d.level ?? localUser.level),
        stats: {
          games_played: Number(d.gamesPlayed ?? 0),
          games_won: Number(d.gamesWon ?? 0),
          total_coins_earned: Number(d.totalCoinsEarned ?? 0),
          xp: Number(d.xp ?? 0),
          streak_days: Number(d.streakDays ?? 0),
          referrals_count: Number(d.referralsCount ?? 0),
          best_scores: {
            neighbor: Number(d.bestNeighbor ?? 0),
            g2048: Number(d.bestG2048 ?? 0),
          },
        },
        settings: {
          sound_enabled: Boolean(d.soundEnabled ?? true),
          haptics_enabled: Boolean(d.hapticsEnabled ?? true),
        },
      },
      equipped: {
        hub_frame: String(d.equippedFrame || 'frame_graphite'),
        neighbor_skin: String(d.equippedNeighborSkin || 'skin_classic_sneak'),
      },
      daily: {
        current_day: Number(d.dailyCurrentDay || 1),
        last_claim_date: d.dailyLastClaimDate ? String(d.dailyLastClaimDate) : null,
      },
      inventory,
      achievements,
      transactions,
      urlOverrides,
      customGames,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function pushProfileAndLeaderboard(
  uid: string,
  user: UserProfile,
  equipped: EquippedMap,
  daily: { current_day: number; last_claim_date: string | null },
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      firstName: safeText(user.first_name, 64, 'Игрок'),
      username: safeText(user.username, 64, 'player'),
      avatarUrl: safeUrl(user.avatar_url),
      coins: Math.max(0, Math.min(10000000, Math.round(user.coins))),
      stars: Math.max(0, Math.min(1000000, Math.round(user.stars))),
      level: Math.max(1, Math.min(500, Math.round(user.level))),
      xp: Math.max(0, Math.min(100000000, Math.round(user.stats.xp))),
      gamesPlayed: Math.max(0, Math.min(1000000, Math.round(user.stats.games_played))),
      gamesWon: Math.max(0, Math.min(1000000, Math.round(user.stats.games_won))),
      totalCoinsEarned: Math.max(0, Math.min(100000000, Math.round(user.stats.total_coins_earned))),
      streakDays: Math.max(0, Math.min(3650, Math.round(user.stats.streak_days))),
      bestNeighbor: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.neighbor || 0))),
      bestG2048: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.g2048 || 0))),
      soundEnabled: Boolean(user.settings.sound_enabled),
      hapticsEnabled: Boolean(user.settings.haptics_enabled),
      equippedFrame: safeId(equipped.hub_frame || 'frame_graphite', 'frame_graphite'),
      equippedNeighborSkin: safeId(equipped.neighbor_skin || 'skin_classic_sneak', 'skin_classic_sneak'),
      dailyCurrentDay: Math.max(1, Math.min(7, Math.round(daily.current_day || 1))),
      dailyLastClaimDate: (daily.last_claim_date || '').slice(0, 16),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  const lbPath = `leaderboard/${uid}`;
  try {
    const lbRef = doc(db, 'leaderboard', uid);
    const frameClass = FRAME_CLASS_MAP[equipped.hub_frame || 'frame_graphite'] || 'hub-frame-default';
    await updateDoc(lbRef, {
      displayName: safeText(user.first_name, 64, 'Игрок'),
      username: safeText(user.username, 64, 'player'),
      frameClass: safeId(frameClass, 'hub-frame-default'),
      xp: Math.max(0, Math.min(100000000, Math.round(user.stats.xp))),
      neighborBest: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.neighbor || 0))),
      g2048Best: Math.max(0, Math.min(10000000, Math.round(user.stats.best_scores.g2048 || 0))),
      level: Math.max(1, Math.min(500, Math.round(user.level))),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Doc might not exist yet if previously deleted
    try {
      await setDoc(doc(db, 'leaderboard', uid), buildLeaderboardPayload(uid, user, equipped, true));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, lbPath);
    }
  }
}

export async function pushInventoryItem(uid: string, itemId: string, quantity: number): Promise<void> {
  const cleanId = safeId(itemId);
  const path = `users/${uid}/inventory/${cleanId}`;
  try {
    const ref = doc(db, 'users', uid, 'inventory', cleanId);
    if (quantity <= 0) {
      await deleteDoc(ref);
      return;
    }
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        quantity: Math.max(0, Math.min(999, Math.round(quantity))),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: uid,
        itemId: cleanId,
        quantity: Math.max(0, Math.min(999, Math.round(quantity))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushUnlockedAchievement(
  uid: string,
  achievementId: string,
  sourceGameId = 'hub',
): Promise<void> {
  const cleanAchId = safeId(achievementId);
  const path = `users/${uid}/achievements/${cleanAchId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'achievements', cleanAchId), {
      ownerUid: uid,
      achievementId: cleanAchId,
      sourceGameId: safeId(sourceGameId, 'hub'),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Already exists (append-only rule rejects overwrite) — safe no-op
  }
}

export async function pushTransaction(uid: string, tx: TransactionRecord): Promise<void> {
  const cleanId = safeId(tx.id);
  const path = `users/${uid}/transactions/${cleanId}`;
  try {
    const payload: Record<string, unknown> = {
      ownerUid: uid,
      type: tx.type,
      title: safeText(tx.title, 120, 'Операция'),
      amountCoins: Math.max(-10000000, Math.min(10000000, Math.round(tx.amount_coins || 0))),
      amountStars: Math.max(-1000000, Math.min(1000000, Math.round(tx.amount_stars || 0))),
      createdAt: serverTimestamp(),
    };
    if (tx.item_id) payload.itemId = safeId(tx.item_id);
    if (tx.game_id) payload.gameId = safeId(tx.game_id);
    await setDoc(doc(db, 'users', uid, 'transactions', cleanId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pushSessionAudit(
  uid: string,
  sessionToken: string,
  gameId: string,
  status: 'completed' | 'rejected' | 'aborted',
  score: number,
  durationSec: number,
): Promise<void> {
  const cleanToken = safeId(sessionToken);
  const path = `users/${uid}/sessions/${cleanToken}`;
  try {
    await setDoc(doc(db, 'users', uid, 'sessions', cleanToken), {
      ownerUid: uid,
      sessionToken: cleanToken.slice(0, 96),
      gameId: safeId(gameId),
      status,
      score: Math.max(0, Math.min(100000000, Math.round(score))),
      durationSec: Math.max(0, Math.min(86400, Math.round(durationSec))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pushGameLink(
  uid: string,
  game: Pick<GameRecord, 'game_id' | 'title' | 'genre' | 'entry_url'>,
  isCustom: boolean,
): Promise<void> {
  const cleanId = safeId(game.game_id);
  const path = `users/${uid}/gameLinks/${cleanId}`;
  try {
    const ref = doc(db, 'users', uid, 'gameLinks', cleanId);
    if (!game.entry_url.trim() && !isCustom) {
      await deleteDoc(ref);
      return;
    }
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: safeText(game.title, 80, 'Game'),
        genre: game.genre,
        entryUrl: safeUrl(game.entry_url),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerUid: uid,
        gameId: cleanId,
        title: safeText(game.title, 80, 'Game'),
        genre: game.genre,
        entryUrl: safeUrl(game.entry_url),
        isCustom,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeGameLink(uid: string, gameId: string): Promise<void> {
  const cleanId = safeId(gameId);
  const path = `users/${uid}/gameLinks/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'gameLinks', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudLeaderboard(scope: LeaderboardScope): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  const orderField = scope === 'neighbor' ? 'neighborBest' : scope === 'g2048' ? 'g2048Best' : 'xp';
  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('visibility', '==', 'public'),
      orderBy(orderField, 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((s, idx) => {
      const d = s.data();
      const score =
        scope === 'neighbor'
          ? Number(d.neighborBest || 0)
          : scope === 'g2048'
            ? Number(d.g2048Best || 0)
            : Number(d.xp || 0);
      return {
        rank: idx + 1,
        user_id: Math.abs(s.id.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)),
        name: String(d.displayName || 'Игрок'),
        username: String(d.username || 'player'),
        frame_class: String(d.frameClass || 'hub-frame-default'),
        score,
        is_current_user: auth.currentUser?.uid === s.id,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
