import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AchievementRecord,
  DailyBonusState,
  EquippedMap,
  GameGenre,
  GameRecord,
  HubToast,
  InventoryItem,
  LeaderboardEntry,
  LeaderboardScope,
  SessionFinishResult,
  ShopCategory,
  ShopItem,
  TabId,
  TransactionRecord,
  UnlockedAchievement,
  UserProfile,
} from './types';
import { apiService } from './services/api';
import { FRAME_CLASS_MAP } from './data/shop';
import {
  CloudStatus,
  fetchCloudGames,
  fetchCloudLeaderboard,
  fetchCloudMe,
} from './services/cloudSync';
import {
  hapticImpact,
  hapticNotification,
  hapticSelection,
} from './services/telegram';
import { soundFx } from './services/sound';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { GamePlayer } from './components/GamePlayer';
import { GameConnectModal } from './components/GameConnectModal';
import {
  ConfirmModal,
  DailyBonusModal,
  PurchaseModal,
  SessionResultModal,
  ToastContainer,
} from './components/Modals';
import { CatalogPage } from './pages/CatalogPage';
import { ShopPage } from './pages/ShopPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { ProfilePage } from './pages/ProfilePage';

interface PurchaseRequestState {
  item: ShopItem;
  context?: string;
  fromGameBridge: boolean;
}

export default function App() {
  const [user, setUser] = useState<UserProfile>(() => apiService.getProfile());
  const [games, setGames] = useState<GameRecord[]>(() => apiService.getGames());
  const [items] = useState<ShopItem[]>(() => apiService.getItems());
  const [achievements] = useState<AchievementRecord[]>(() => apiService.getAchievements());
  const [unlockedAchievements, setUnlockedAchievements] = useState<UnlockedAchievement[]>(
    () => apiService.getUnlockedAchievements(),
  );
  const [inventory, setInventory] = useState<InventoryItem[]>(() => apiService.getInventory());
  const [equipped, setEquipped] = useState<EquippedMap>(() => apiService.getEquipped());
  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => apiService.getTransactions());
  const [dailyBonus, setDailyBonus] = useState<DailyBonusState>(() => apiService.getDailyBonusState());

  const [activeTab, setActiveTab] = useState<TabId>('games');
  const [shopCategory, setShopCategory] = useState<ShopCategory>('skins');
  const [leaderboardScope, setLeaderboardScope] = useState<LeaderboardScope>('global');

  const [activeGame, setActiveGame] = useState<GameRecord | null>(null);
  const [playerInstanceKey, setPlayerInstanceKey] = useState(0);

  const [dailyModalOpen, setDailyModalOpen] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [purchaseModal, setPurchaseModal] = useState<PurchaseRequestState | null>(null);
  const [sessionResult, setSessionResult] = useState<{ result: SessionFinishResult; gameTitle: string } | null>(null);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [toasts, setToasts] = useState<HubToast[]>([]);

  const [cloudStatus, setCloudStatus] = useState<CloudStatus>('local_browser');
  const [cloudErrorCode, setCloudErrorCode] = useState<string | undefined>(undefined);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [cloudLeaderboard, setCloudLeaderboard] = useState<LeaderboardEntry[] | null>(null);

  const purchaseSeqRef = useRef(0);
  const [pendingPurchaseOutcome, setPendingPurchaseOutcome] = useState<{
    seq: number;
    granted: boolean;
    itemId: string;
    reason?: string;
  } | null>(null);

  const refreshAllState = useCallback(() => {
    setUser(apiService.getProfile());
    setGames(apiService.getGames());
    setInventory(apiService.getInventory());
    setEquipped(apiService.getEquipped());
    setUnlockedAchievements(apiService.getUnlockedAchievements());
    setTransactions(apiService.getTransactions());
    setDailyBonus(apiService.getDailyBonusState());
  }, []);

  const pushToast = useCallback((toast: Omit<HubToast, 'id'>) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  const frameClass = useMemo(
    () => FRAME_CLASS_MAP[equipped.hub_frame || 'frame_graphite'] || 'hub-frame-default',
    [equipped.hub_frame],
  );

  const equippedSkinsList = useMemo(
    () => Object.values(equipped).filter((v): v is string => Boolean(v)),
    [equipped],
  );

  const syncWithCloudflareD1 = useCallback(
    async (showFeedback = false) => {
      setCloudSyncing(true);
      try {
        const result = await fetchCloudMe();
        setCloudStatus(result.status);
        setCloudErrorCode(result.errorCode);
        if (result.status === 'connected' && result.snapshot) {
          apiService.setCloudActive(true);
          apiService.applyCloudSnapshot(result.snapshot);
          refreshAllState();
          if (showFeedback) {
            pushToast({
              title: 'Облако синхронизировано',
              subtitle: `Telegram ID ${user.id} · Cloudflare D1`,
              kind: 'success',
            });
          }
        } else {
          apiService.setCloudActive(false);
          setCloudLeaderboard(null);
          // Even outside Telegram, pull the shared read-only game catalog from D1
          const sharedCatalog = await fetchCloudGames();
          if (sharedCatalog) {
            apiService.applyCloudCatalog(sharedCatalog.customGames, sharedCatalog.urlOverrides);
            setGames(apiService.getGames());
          }
          if (showFeedback) {
            const notConfiguredHint =
              result.errorCode === 'bot_token_not_configured'
                ? 'Не найден Runtime-секрет TELEGRAM_BOT_TOKEN в Worker'
                : result.errorCode === 'db_not_configured'
                  ? 'Не подключён D1 Binding с именем DB'
                  : 'Проверьте базу DB и TELEGRAM_BOT_TOKEN в Cloudflare';
            const msgMap: Record<CloudStatus, [string, string]> = {
              connected: ['Синхронизация активна', `Telegram ID ${user.id}`],
              local_browser: ['Открыто вне Telegram', 'В браузере используется локальное сохранение'],
              not_configured: ['Ожидается настройка Cloudflare', notConfiguredHint],
              unauthorized: ['Ошибка проверки Telegram', 'Продолжаем работу локально'],
              unavailable: ['Нет связи с сервером', 'Попробуйте чуть позже'],
            };
            const [title, subtitle] = msgMap[result.status];
            pushToast({ title, subtitle, kind: result.status === 'local_browser' ? 'info' : 'warning' });
          }
        }
      } finally {
        setCloudSyncing(false);
      }
    },
    [pushToast, refreshAllState, user.id],
  );

  // Wire authoritative Cloudflare D1 snapshots back into React state + silent boot sync
  useEffect(() => {
    apiService.setCloudSnapshotListener(() => {
      refreshAllState();
    });
    syncWithCloudflareD1(false).catch(() => {});
    return () => {
      apiService.setCloudSnapshotListener(null);
    };
  }, [refreshAllState, syncWithCloudflareD1]);

  // Refresh shared catalog & real online player counts softly every 30s while on Games tab
  useEffect(() => {
    if (activeTab !== 'games' || activeGame) return;
    let cancelled = false;
    const refreshCatalog = () => {
      fetchCloudGames()
        .then((sharedCatalog) => {
          if (!cancelled && sharedCatalog) {
            apiService.applyCloudCatalog(sharedCatalog.customGames, sharedCatalog.urlOverrides);
            setGames(apiService.getGames());
          }
        })
        .catch(() => {});
    };
    const timer = window.setInterval(refreshCatalog, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeTab, activeGame]);

  // Fetch bounded cloud leaderboard from D1 when tab is open and connected
  useEffect(() => {
    if (activeTab !== 'leaderboard' || cloudStatus !== 'connected') return;
    let cancelled = false;
    fetchCloudLeaderboard(leaderboardScope)
      .then((rows) => {
        if (!cancelled && rows.length > 0) {
          setCloudLeaderboard(rows);
        }
      })
      .catch(() => {
        if (!cancelled) setCloudLeaderboard(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, cloudStatus, leaderboardScope, user.stats.xp]);

  const handleCloudRefresh = () => {
    syncWithCloudflareD1(true).catch(() => {});
  };

  const cloudStatusNote = useMemo(() => {
    if (cloudStatus === 'connected') {
      return `Telegram ID ${user.id} · Cloudflare D1`;
    }
    if (cloudStatus === 'not_configured') {
      if (cloudErrorCode === 'bot_token_not_configured') {
        return `ID ${user.id} · D1 подключена, не виден TELEGRAM_BOT_TOKEN`;
      }
      if (cloudErrorCode === 'db_not_configured') {
        return `ID ${user.id} · не подключена база D1 (DB)`;
      }
      return `ID ${user.id} · ждёт базу D1 и токен бота`;
    }
    if (cloudStatus === 'unauthorized') {
      return `ID ${user.id} · ошибка подписи Telegram`;
    }
    if (cloudStatus === 'unavailable') {
      return `ID ${user.id} · нет связи, локальный режим`;
    }
    return `ID ${user.id} · локальный режим (вне Telegram)`;
  }, [cloudErrorCode, cloudStatus, user.id]);

  const leaderboardData = useMemo(() => {
    const local = apiService.getLeaderboard(leaderboardScope);
    if (cloudStatus !== 'connected' || !cloudLeaderboard || cloudLeaderboard.length === 0) {
      return local;
    }
    const current = cloudLeaderboard.find((e) => e.is_current_user) || local.currentUser;
    return { entries: cloudLeaderboard, currentUser: current };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudLeaderboard, cloudStatus, leaderboardScope, user.stats.xp, user.stats.best_scores, equipped.hub_frame]);

  const handleTabChange = (tab: TabId) => {
    hapticSelection();
    soundFx.tap();
    setActiveTab(tab);
  };

  const handlePlayGame = (game: GameRecord) => {
    hapticImpact('medium');
    soundFx.tap();
    setActiveGame(game);
    setPlayerInstanceKey((k) => k + 1);
  };

  const handleComingSoon = (game: GameRecord) => {
    hapticImpact('light');
    soundFx.tap();
    pushToast({
      title: `«${game.title}» скоро выйдет`,
      subtitle: 'Добавим игру в следующем обновлении хаба',
      kind: 'info',
    });
  };

  const handleToggleSound = () => {
    const next = !user.settings.sound_enabled;
    apiService.updateSettings({ sound_enabled: next });
    refreshAllState();
    hapticImpact('light');
    if (next) soundFx.tap();
  };

  const handleToggleHaptics = () => {
    const next = !user.settings.haptics_enabled;
    apiService.updateSettings({ haptics_enabled: next });
    refreshAllState();
    soundFx.tap();
    if (next) hapticImpact('light');
  };

  const handleClaimDaily = () => {
    const res = apiService.claimDailyBonus();
    if (res.ok) {
      hapticNotification('success');
      soundFx.win();
      refreshAllState();
      pushToast({
        title: `Получено +${res.coins} монет и +${res.xp} XP`,
        subtitle: `Бонус за день ${res.day}`,
        kind: 'success',
      });
    } else {
      pushToast({ title: res.error || 'Недоступно', kind: 'warning' });
    }
  };

  const handleBuyRequestFromShop = (item: ShopItem) => {
    hapticImpact('light');
    soundFx.tap();
    setPurchaseModal({ item, fromGameBridge: false });
  };

  const handleBuyRequestFromGame = useCallback((item: ShopItem, context: string) => {
    hapticImpact('light');
    setPurchaseModal({ item, context, fromGameBridge: true });
  }, []);

  const emitBridgePurchaseResult = (granted: boolean, itemId: string, reason?: string) => {
    purchaseSeqRef.current += 1;
    setPendingPurchaseOutcome({
      seq: purchaseSeqRef.current,
      granted,
      itemId,
      reason,
    });
  };

  const handleConfirmCoinsPurchase = () => {
    if (!purchaseModal) return;
    const { item, fromGameBridge } = purchaseModal;
    const res = apiService.buyItemWithCoins(item.item_id);
    if (res.ok) {
      hapticNotification('success');
      soundFx.coin();
      refreshAllState();
      pushToast({
        title: `Куплено: ${item.title}`,
        subtitle: item.consumable ? 'Добавлено в инвентарь' : 'Теперь можно надеть в профиле',
        kind: 'success',
      });
      if (fromGameBridge) emitBridgePurchaseResult(true, item.item_id);
    } else {
      hapticNotification('error');
      soundFx.error();
      pushToast({ title: res.error || 'Ошибка покупки', kind: 'error' });
      if (fromGameBridge) emitBridgePurchaseResult(false, item.item_id, res.error);
    }
    setPurchaseModal(null);
  };

  const handleConfirmStarsPurchase = () => {
    if (!purchaseModal) return;
    const { item, fromGameBridge } = purchaseModal;
    const res = apiService.createStarsInvoice(item.item_id);
    if (res.ok) {
      hapticNotification('success');
      soundFx.win();
      refreshAllState();
      pushToast({
        title: `Оплачено ${item.price_stars} Stars`,
        subtitle: item.grant_coins
          ? `Начислено +${item.grant_coins} монет и +${item.grant_xp || 0} XP`
          : `Предмет «${item.title}» добавлен`,
        kind: 'success',
      });
      if (fromGameBridge) emitBridgePurchaseResult(true, item.item_id);
    } else {
      hapticNotification('error');
      soundFx.error();
      pushToast({ title: res.error || 'Ошибка счета Stars', kind: 'error' });
      if (fromGameBridge) emitBridgePurchaseResult(false, item.item_id, res.error);
    }
    setPurchaseModal(null);
  };

  const handleCancelPurchase = () => {
    if (purchaseModal?.fromGameBridge) {
      emitBridgePurchaseResult(false, purchaseModal.item.item_id, 'user_cancelled');
    }
    setPurchaseModal(null);
  };

  const handleEquipToggle = (item: ShopItem) => {
    if (item.slot !== 'hub_frame' && item.slot !== 'neighbor_skin') return;
    const isAlreadyEquipped = equipped[item.slot] === item.item_id;
    const res = apiService.equipItem(item.slot, isAlreadyEquipped ? null : item.item_id);
    if (res.ok) {
      hapticImpact('light');
      soundFx.equip();
      refreshAllState();
      pushToast({
        title: isAlreadyEquipped ? 'Возвращен базовый вид' : `Надето: ${item.title}`,
        kind: 'info',
      });
    } else {
      pushToast({ title: res.error || 'Не удалось применить', kind: 'error' });
    }
  };

  const handleSessionFinished = useCallback(
    (result: SessionFinishResult) => {
      refreshAllState();
      setSessionResult({
        result,
        gameTitle: activeGame?.title || result.gameId,
      });
    },
    [activeGame?.title, refreshAllState],
  );

  const handleAchievementUnlocked = useCallback(
    (ach: AchievementRecord) => {
      refreshAllState();
      pushToast({
        title: `Достижение: ${ach.title}`,
        subtitle: `+${ach.reward_coins} монет · +${ach.reward_xp} XP`,
        kind: 'success',
      });
    },
    [pushToast, refreshAllState],
  );

  const handleGameCatalogCloudResult = useCallback(
    (res: { ok: boolean; error?: string; games: GameRecord[] }) => {
      setGames(res.games);
      if (!res.ok) {
        pushToast({
          title: 'Не сохранено в облако',
          subtitle: res.error || 'Проверьте связь с Cloudflare D1',
          kind: 'error',
        });
      }
    },
    [pushToast],
  );

  const handleSaveGameUrl = (gameId: string, url: string, coverUrl?: string) => {
    const res = apiService.updateGameEntryUrl(gameId, url, handleGameCatalogCloudResult, coverUrl);
    if (res.ok) {
      setGames(res.games);
      if (cloudStatus !== 'connected') {
        pushToast({
          title: 'Сохранено только локально',
          subtitle: 'Откройте хаб в Telegram, чтобы обновить общий каталог',
          kind: 'warning',
        });
      }
    }
    return res;
  };

  const handleAddCustomGame = (input: {
    title: string;
    description: string;
    genre: Exclude<GameGenre, 'all' | 'coming_soon'>;
    entryUrl: string;
    coverUrl?: string;
  }) => {
    const res = apiService.addCustomGame(input, handleGameCatalogCloudResult);
    if (res.ok) {
      setGames(res.games);
      if (cloudStatus !== 'connected') {
        pushToast({
          title: 'Игра сохранена только на этом устройстве',
          subtitle: 'Добавьте её из Telegram, чтобы видели все устройства',
          kind: 'warning',
        });
      }
    }
    return res;
  };

  const handleRemoveCustomGame = (gameId: string) => {
    setGames(apiService.removeCustomGame(gameId, handleGameCatalogCloudResult));
  };

  const handleRequestExitGame = (hasActiveSession: boolean) => {
    hapticImpact('light');
    if (hasActiveSession) {
      setExitConfirmOpen(true);
    } else {
      setActiveGame(null);
    }
  };

  const handleResetData = () => {
    apiService.resetAllData();
    refreshAllState();
    setResetConfirmOpen(false);
    setActiveGame(null);
    setSessionResult(null);
    hapticNotification('warning');
    soundFx.tap();
    pushToast({
      title: 'Тестовые данные сброшены',
      subtitle: 'Профиль и магазин вернулись к стартовому состоянию',
      kind: 'info',
    });
  };

  const isGameOverlayPaused = Boolean(purchaseModal || exitConfirmOpen || sessionResult);

  return (
    <div className="min-h-dvh desktop-ambient flex justify-center">
      {/* Mobile-first Telegram Mini App Shell (max 440px centered on desktop) */}
      <div className="relative w-full max-w-[440px] min-h-dvh bg-[#0B0E14] text-[#F3F6FA] flex flex-col border-x border-[rgba(0,210,255,0.1)] shadow-2xl shadow-black/60">
        <Header
          user={user}
          frameClass={frameClass}
          dailyAvailable={dailyBonus.available}
          onOpenDaily={() => {
            hapticImpact('light');
            soundFx.tap();
            setDailyModalOpen(true);
          }}
          onOpenProfile={() => handleTabChange('profile')}
          onOpenStarsShop={() => {
            hapticSelection();
            soundFx.tap();
            setShopCategory('stars');
            setActiveTab('shop');
          }}
        />

        <main className="flex-1 pb-[72px] overflow-x-clip">
          {activeTab === 'games' && (
            <CatalogPage
              games={games}
              onPlayGame={handlePlayGame}
              onNotifyComingSoon={handleComingSoon}
            />
          )}

          {activeTab === 'shop' && (
            <ShopPage
              items={items}
              inventory={inventory}
              equipped={equipped}
              activeCategory={shopCategory}
              onCategoryChange={(cat) => {
                hapticSelection();
                soundFx.tap();
                setShopCategory(cat);
              }}
              onBuyClick={handleBuyRequestFromShop}
              onEquipClick={handleEquipToggle}
            />
          )}

          {activeTab === 'leaderboard' && (
            <LeaderboardPage
              scope={leaderboardScope}
              entries={leaderboardData.entries}
              currentUser={leaderboardData.currentUser}
              isCloudLive={Boolean(cloudStatus === 'connected' && cloudLeaderboard && cloudLeaderboard.length > 0)}
              onScopeChange={(scope) => {
                hapticSelection();
                soundFx.tap();
                setLeaderboardScope(scope);
              }}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePage
              user={user}
              frameClass={frameClass}
              items={items}
              inventory={inventory}
              equipped={equipped}
              achievements={achievements}
              unlockedAchievements={unlockedAchievements}
              connectedGamesCount={games.filter((g) => Boolean(g.entry_url.trim())).length}
              transactions={transactions}
              cloudConnected={cloudStatus === 'connected'}
              cloudStatusNote={cloudStatusNote}
              cloudSyncing={cloudSyncing}
              onCloudRefresh={handleCloudRefresh}
              onEquipToggle={handleEquipToggle}
              onOpenGameConnect={() => {
                hapticImpact('light');
                soundFx.tap();
                setConnectModalOpen(true);
              }}
              onToggleSound={handleToggleSound}
              onToggleHaptics={handleToggleHaptics}
              onRequestReset={() => {
                hapticImpact('light');
                setResetConfirmOpen(true);
              }}
              onCopiedReferral={() => {
                hapticNotification('success');
                soundFx.tap();
                pushToast({
                  title: 'Ссылка скопирована',
                  subtitle: 'Отправьте ее друзьям в Telegram',
                  kind: 'success',
                });
              }}
            />
          )}
        </main>

        <BottomNav activeTab={activeTab} onChange={handleTabChange} />

        {/* Fullscreen Game Player Overlay */}
        {activeGame && (
          <GamePlayer
            key={`${activeGame.game_id}_${playerInstanceKey}`}
            game={activeGame}
            user={user}
            equippedSkins={equippedSkinsList}
            soundEnabled={user.settings.sound_enabled}
            pendingPurchaseOutcome={pendingPurchaseOutcome}
            onToggleSound={handleToggleSound}
            onRequestExit={handleRequestExitGame}
            onRequestPurchase={handleBuyRequestFromGame}
            onAchievementUnlocked={handleAchievementUnlocked}
            onSessionFinished={handleSessionFinished}
            onUserSync={() => refreshAllState()}
            isOverlayPaused={isGameOverlayPaused}
          />
        )}

        {/* Modals */}
        {connectModalOpen && (
          <GameConnectModal
            games={games}
            onSaveUrl={handleSaveGameUrl}
            onAddCustomGame={handleAddCustomGame}
            onRemoveCustomGame={handleRemoveCustomGame}
            onClose={() => setConnectModalOpen(false)}
            onNotify={(title, subtitle, kind) => pushToast({ title, subtitle, kind: kind || 'info' })}
          />
        )}
        {dailyModalOpen && (
          <DailyBonusModal
            state={dailyBonus}
            onClaim={handleClaimDaily}
            onClose={() => setDailyModalOpen(false)}
          />
        )}

        {purchaseModal && (
          <PurchaseModal
            item={purchaseModal.item}
            context={purchaseModal.context}
            userCoins={user.coins}
            userStars={user.stars}
            onConfirmCoins={handleConfirmCoinsPurchase}
            onConfirmStars={handleConfirmStarsPurchase}
            onCancel={handleCancelPurchase}
          />
        )}

        {sessionResult && (
          <SessionResultModal
            result={sessionResult.result}
            gameTitle={sessionResult.gameTitle}
            onClose={() => {
              setSessionResult(null);
              setActiveGame(null);
            }}
            onPlayAgain={() => {
              setSessionResult(null);
              setPlayerInstanceKey((k) => k + 1);
            }}
          />
        )}

        {exitConfirmOpen && (
          <ConfirmModal
            title="Выйти из игры?"
            description="Текущая сессия активна. Если выйти сейчас, несохраненный прогресс будет сброшен."
            confirmLabel="Выйти"
            danger
            onCancel={() => setExitConfirmOpen(false)}
            onConfirm={() => {
              setExitConfirmOpen(false);
              setActiveGame(null);
            }}
          />
        )}

        {resetConfirmOpen && (
          <ConfirmModal
            title="Сбросить данные?"
            description="Баланс монет, Stars, инвентарь, история транзакций и рекорды вернутся к стартовым значениям."
            confirmLabel="Сбросить"
            danger
            onCancel={() => setResetConfirmOpen(false)}
            onConfirm={handleResetData}
          />
        )}

        <ToastContainer toasts={toasts} />
      </div>
    </div>
  );
}
