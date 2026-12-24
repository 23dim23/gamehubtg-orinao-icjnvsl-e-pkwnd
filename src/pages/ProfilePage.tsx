import { useState } from 'react';
import {
  Check,
  ChevronRight,
  Cloud,
  CloudOff,
  Copy,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AchievementRecord,
  EquippedMap,
  InventoryItem,
  ShopItem,
  TransactionRecord,
  UnlockedAchievement,
  UserProfile,
} from '../types';
import { RARITY_META } from '../data/shop';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { ItemIcon } from '../components/ItemIcon';
import { copyToClipboard } from '../services/telegram';

interface ProfilePageProps {
  user: UserProfile;
  frameClass: string;
  items: ShopItem[];
  inventory: InventoryItem[];
  equipped: EquippedMap;
  achievements: AchievementRecord[];
  unlockedAchievements: UnlockedAchievement[];
  connectedGamesCount: number;
  transactions: TransactionRecord[];
  cloudEmail: string | null;
  cloudSyncing: boolean;
  onCloudSignIn: () => void;
  onCloudSignOut: () => void;
  onCloudRefresh: () => void;
  onEquipToggle: (item: ShopItem) => void;
  onOpenGameConnect: () => void;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onRequestReset: () => void;
  onCopiedReferral: () => void;
}

export function ProfilePage({
  user,
  frameClass,
  items,
  inventory,
  equipped,
  achievements,
  unlockedAchievements,
  connectedGamesCount,
  transactions,
  cloudEmail,
  cloudSyncing,
  onCloudSignIn,
  onCloudSignOut,
  onCloudRefresh,
  onEquipToggle,
  onOpenGameConnect,
  onToggleSound,
  onToggleHaptics,
  onRequestReset,
  onCopiedReferral,
}: ProfilePageProps) {
  const [copied, setCopied] = useState(false);

  const referralUrl = `https://t.me/nexus_play_bot?start=${user.referral_code}`;

  const handleCopyRef = async () => {
    await copyToClipboard(referralUrl);
    setCopied(true);
    onCopiedReferral();
    window.setTimeout(() => setCopied(false), 1800);
  };

  const ownedEntries = inventory
    .map((inv) => {
      const item = items.find((i) => i.item_id === inv.item_id);
      return item ? { inv, item } : null;
    })
    .filter((entry): entry is { inv: InventoryItem; item: ShopItem } => entry !== null);

  return (
    <div className="px-3.5 pt-3.5 pb-6 space-y-4">
      {/* Player Card */}
      <section className="nexus-card rounded-2xl p-4 flex items-center gap-3.5">
        <AvatarWithFrame src={user.avatar_url} name={user.first_name} frameClass={frameClass} size="lg" />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2">
            <h1 className="text-[18px] font-bold text-[#F3F6FA] truncate">{user.first_name}</h1>
            <span className="text-[11px] font-mono text-[#00D2FF] shrink-0">
              ID {user.id}
            </span>
          </div>
          <div className="text-[12.5px] text-[#8A94A6] truncate">
            @{user.username} · {user.is_telegram_env ? 'Telegram' : 'Браузер (демо)'}
          </div>
          <div className="pt-1.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-[#8A94A6]">
              <span>Уровень {user.level}</span>
              <span className="font-mono tabular-nums text-[#00D2FF]">
                {user.stats.xp.toLocaleString('ru-RU')} XP
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#0B0E14] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00D2FF] to-[#2563EB]"
                style={{ width: `${Math.min(100, ((user.stats.xp % 600) / 600) * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Stats Grid */}
      <section className="grid grid-cols-2 gap-2.5">
        <div className="nexus-card rounded-xl p-3">
          <div className="text-[11.5px] text-[#8A94A6]">Сыграно игр</div>
          <div className="text-[19px] font-bold font-mono tabular-nums text-[#F3F6FA] mt-0.5">
            {user.stats.games_played}
          </div>
        </div>
        <div className="nexus-card rounded-xl p-3">
          <div className="text-[11.5px] text-[#8A94A6]">Заработано монет</div>
          <div className="text-[19px] font-bold font-mono tabular-nums text-[#F5B942] mt-0.5">
            {user.stats.total_coins_earned.toLocaleString('ru-RU')}
          </div>
        </div>
        <div className="nexus-card rounded-xl p-3">
          <div className="text-[11.5px] text-[#8A94A6]">Опыт (XP)</div>
          <div className="text-[19px] font-bold font-mono tabular-nums text-[#00D2FF] mt-0.5">
            {user.stats.xp.toLocaleString('ru-RU')}
          </div>
        </div>
        <div className="nexus-card rounded-xl p-3">
          <div className="text-[11.5px] text-[#8A94A6]">Серия дней</div>
          <div className="text-[19px] font-bold font-mono tabular-nums text-[#F3F6FA] mt-0.5">
            {user.stats.streak_days}
          </div>
        </div>
      </section>

      {/* Firebase Cloud Account Sync */}
      <section className="nexus-card rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                cloudEmail ? 'bg-[#22C55E]/15 text-[#22C55E]' : 'bg-[#1C2332] text-[#8A94A6]'
              }`}
            >
              {cloudEmail ? <Cloud className="w-4.5 h-4.5" /> : <CloudOff className="w-4.5 h-4.5" />}
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-[#F3F6FA]">
                {cloudEmail ? 'Firebase подключен' : 'Облачное сохранение'}
              </div>
              <div className="text-[11px] text-[#8A94A6] truncate">
                {cloudEmail || 'Сейчас данные хранятся локально'}
              </div>
            </div>
          </div>

          {cloudEmail && (
            <button
              type="button"
              onClick={onCloudRefresh}
              disabled={cloudSyncing}
              className="w-8 h-8 rounded-lg bg-[#0B0E14] border border-white/10 flex items-center justify-center text-[#00D2FF] disabled:opacity-50 shrink-0"
              aria-label="Синхронизировать с облаком"
              title="Синхронизировать с облаком"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${cloudSyncing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        {cloudEmail ? (
          <button
            type="button"
            onClick={onCloudSignOut}
            className="w-full flex items-center justify-center gap-1.5 h-9 rounded-xl bg-[#0B0E14] border border-white/10 text-[12px] font-medium text-[#8A94A6] hover:text-[#F3F6FA]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Выйти из Google-аккаунта</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onCloudSignIn}
            disabled={cloudSyncing}
            className="w-full h-10 rounded-xl nexus-btn-primary text-[12.5px] font-semibold disabled:opacity-50"
          >
            {cloudSyncing ? 'Подключение...' : 'Войти через Google и синхронизировать'}
          </button>
        )}
      </section>

      {/* External Games Connection (Cloudflare Pages / SDK) */}
      <button
        type="button"
        onClick={onOpenGameConnect}
        className="w-full nexus-card nexus-card-hover rounded-2xl p-3.5 flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#00D2FF]/15 text-[#00D2FF] flex items-center justify-center shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[#F3F6FA]">
              Подключение игр и SDK
            </div>
            <div className="text-[11.5px] text-[#8A94A6] truncate">
              Ссылки Cloudflare Pages · Подключено: {connectedGamesCount}
            </div>
          </div>
        </div>
        <ChevronRight className="w-4.5 h-4.5 text-[#8A94A6] shrink-0" />
      </button>

      {/* Achievements Section */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[#F3F6FA]">Достижения</h2>
          <span className="text-[12px] font-mono text-[#00D2FF] tabular-nums">
            {unlockedAchievements.length} / {achievements.length}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {achievements.map((ach) => {
            const isUnlocked = unlockedAchievements.some((u) => u.achievement_id === ach.achievement_id);
            const rarity = RARITY_META[ach.rarity];
            return (
              <div
                key={ach.achievement_id}
                className={`nexus-card rounded-xl p-2.5 space-y-1.5 ${
                  isUnlocked ? 'border-[#00D2FF]/40' : 'opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      isUnlocked ? 'bg-[#00D2FF]/15' : 'bg-[#0B0E14]'
                    }`}
                  >
                    {isUnlocked ? (
                      <ItemIcon
                        name={ach.icon_name}
                        color={ach.rarity === 'legendary' ? '#F5B942' : '#00D2FF'}
                        className="w-4 h-4"
                      />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-[#8A94A6]" />
                    )}
                  </div>
                  <span className={`text-[10px] font-medium ${rarity.textClass}`}>
                    {isUnlocked ? 'Открыто' : `+${ach.reward_coins}`}
                  </span>
                </div>
                <div className="text-[12px] font-semibold text-[#F3F6FA] leading-snug line-clamp-1">
                  {ach.title}
                </div>
                <div className="text-[10.5px] text-[#8A94A6] leading-snug line-clamp-2">
                  {ach.description}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Inventory & Equipped Skins */}
      <section className="space-y-2.5">
        <h2 className="text-[14px] font-semibold text-[#F3F6FA]">
          Коллекция и инвентарь ({ownedEntries.length})
        </h2>
        <div className="nexus-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
          {ownedEntries.length === 0 ? (
            <div className="p-4 text-[12.5px] text-[#8A94A6] text-center">
              Пока нет предметов. Загляните в магазин.
            </div>
          ) : (
            ownedEntries.map(({ inv, item }) => {
              const isEquippable = item.slot === 'hub_frame' || item.slot === 'neighbor_skin';
              const isEquipped =
                (item.slot === 'hub_frame' && equipped.hub_frame === item.item_id) ||
                (item.slot === 'neighbor_skin' && equipped.neighbor_skin === item.item_id);
              const rarity = RARITY_META[item.rarity];

              return (
                <div
                  key={item.item_id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 min-h-[58px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl bg-gradient-to-br ${item.preview_gradient} flex items-center justify-center shrink-0 border border-white/10`}
                    >
                      <ItemIcon name={item.icon_name} color={item.preview_accent} className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#F3F6FA] truncate">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-[#8A94A6] flex items-center gap-1.5">
                        <span className={rarity.textClass}>{rarity.label}</span>
                        {item.consumable && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#F3F6FA]">×{inv.quantity}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {isEquippable ? (
                    <button
                      type="button"
                      onClick={() => onEquipToggle(item)}
                      className={`h-8 px-3 rounded-lg text-[12px] font-semibold shrink-0 transition-colors ${
                        isEquipped
                          ? 'bg-[#00D2FF]/15 text-[#00D2FF] border border-[#00D2FF]/45'
                          : 'bg-[#1C2434] text-[#F3F6FA] hover:bg-[#242F44]'
                      }`}
                    >
                      {isEquipped ? 'Снять' : 'Надеть'}
                    </button>
                  ) : (
                    <span className="text-[11.5px] font-medium text-[#8A94A6] shrink-0">
                      Активен
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Referral Program */}
      <section className="nexus-card rounded-2xl p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[14px] font-semibold text-[#F3F6FA]">Пригласите друзей</h2>
          <span className="text-[11.5px] text-[#00D2FF] font-mono tabular-nums">
            Друзей: {user.stats.referrals_count}
          </span>
        </div>
        <p className="text-[12px] text-[#8A94A6] leading-snug">
          Делитесь ссылкой и получайте +150 монет за каждого нового игрока.
        </p>
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#0B0E14] border border-white/[0.08] flex items-center text-[11.5px] font-mono text-[#C8D0DD] truncate">
            {referralUrl}
          </div>
          <button
            type="button"
            onClick={handleCopyRef}
            className="flex items-center gap-1.5 h-10 px-3.5 rounded-xl nexus-btn-primary text-[12px] font-semibold shrink-0"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Готово' : 'Копировать'}</span>
          </button>
        </div>
      </section>

      {/* Settings */}
      <section className="nexus-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
        <button
          type="button"
          onClick={onToggleSound}
          className="w-full flex items-center justify-between px-3.5 h-[52px] text-left hover:bg-white/[0.02] transition-colors"
        >
          <span className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#F3F6FA]">
            {user.settings.sound_enabled ? (
              <Volume2 className="w-4.5 h-4.5 text-[#00D2FF]" />
            ) : (
              <VolumeX className="w-4.5 h-4.5 text-[#8A94A6]" />
            )}
            <span>Звуковые эффекты</span>
          </span>
          <span
            className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              user.settings.sound_enabled ? 'bg-[#00D2FF] justify-end' : 'bg-[#252D3D] justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleHaptics}
          className="w-full flex items-center justify-between px-3.5 h-[52px] text-left hover:bg-white/[0.02] transition-colors"
        >
          <span className="flex items-center gap-2.5 text-[13.5px] font-medium text-[#F3F6FA]">
            <Smartphone
              className={`w-4.5 h-4.5 ${
                user.settings.haptics_enabled ? 'text-[#00D2FF]' : 'text-[#8A94A6]'
              }`}
            />
            <span>Вибрация (Haptic)</span>
          </span>
          <span
            className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
              user.settings.haptics_enabled ? 'bg-[#00D2FF] justify-end' : 'bg-[#252D3D] justify-start'
            }`}
          >
            <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
          </span>
        </button>
      </section>

      {/* Recent Transactions */}
      {transactions.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-[14px] font-semibold text-[#F3F6FA]">История операций</h2>
          <div className="nexus-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {transactions.slice(0, 6).map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="text-[12.5px] text-[#F3F6FA] truncate">{tx.title}</div>
                  <div className="text-[10.5px] text-[#8A94A6]">
                    {new Date(tx.created_at).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
                <div className="text-right font-mono text-[12px] font-semibold tabular-nums shrink-0">
                  {tx.amount_stars !== undefined && tx.amount_stars !== 0 && (
                    <div className="text-[#00D2FF]">
                      {tx.amount_stars > 0 ? `+${tx.amount_stars}` : tx.amount_stars} ★
                    </div>
                  )}
                  {tx.amount_coins !== undefined && tx.amount_coins !== 0 && (
                    <div className={tx.amount_coins > 0 ? 'text-[#F5B942]' : 'text-[#8A94A6]'}>
                      {tx.amount_coins > 0 ? `+${tx.amount_coins}` : tx.amount_coins} мон.
                    </div>
                  )}
                  {tx.type === 'anti_cheat_blocked' && (
                    <div className="text-[#F87171]">Отклонено</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Reset Test Data */}
      <button
        type="button"
        onClick={onRequestReset}
        className="w-full flex items-center justify-center gap-2 min-h-[46px] rounded-xl bg-[#141923] border border-[#EF4444]/30 text-[13px] font-medium text-[#FCA5A5] hover:bg-[#EF4444]/10 transition-colors"
      >
        <RotateCcw className="w-4 h-4" />
        <span>Сбросить тестовые данные</span>
      </button>
    </div>
  );
}
