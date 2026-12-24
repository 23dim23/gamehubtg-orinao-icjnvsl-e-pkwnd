import {
  CheckCircle2,
  Coins,
  Gift,
  ShieldAlert,
  Star,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  DailyBonusState,
  HubToast,
  SessionFinishResult,
  ShopItem,
} from '../types';
import { RARITY_META } from '../data/shop';
import { ItemIcon } from './ItemIcon';

/* ─── Session Result Modal ─── */
interface SessionResultModalProps {
  result: SessionFinishResult;
  gameTitle: string;
  onClose: () => void;
  onPlayAgain: () => void;
}

export function SessionResultModal({
  result,
  gameTitle,
  onClose,
  onPlayAgain,
}: SessionResultModalProps) {
  const isBlocked = !result.accepted;
  const isWin = result.accepted && result.result === 'win';

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full max-w-[440px] rounded-t-3xl sm:rounded-3xl bg-[#141923] border border-[rgba(0,210,255,0.2)] p-5 space-y-4 animate-slide-up pb-safe">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                isBlocked
                  ? 'bg-[#EF4444]/15 text-[#F87171]'
                  : isWin
                    ? 'bg-[#F5B942]/15 text-[#F5B942]'
                    : 'bg-[#00D2FF]/15 text-[#00D2FF]'
              }`}
            >
              {isBlocked ? (
                <ShieldAlert className="w-6 h-6" />
              ) : isWin ? (
                <Trophy className="w-6 h-6" />
              ) : (
                <XCircle className="w-6 h-6" />
              )}
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#F3F6FA] leading-tight">
                {isBlocked
                  ? 'Результат отклонен'
                  : isWin
                    ? 'Победа!'
                    : 'Партия завершена'}
              </h2>
              <p className="text-[12.5px] text-[#8A94A6] mt-0.5">{gameTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8A94A6] hover:text-[#F3F6FA] hover:bg-white/5"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Metrics Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-[#0B0E14] p-3 text-center">
            <div className="text-[11px] text-[#8A94A6]">Очки</div>
            <div className="text-[17px] font-semibold font-mono tabular-nums text-[#F3F6FA] mt-0.5">
              {result.score.toLocaleString('ru-RU')}
            </div>
          </div>
          <div className="rounded-xl bg-[#0B0E14] p-3 text-center">
            <div className="text-[11px] text-[#8A94A6]">Монеты</div>
            <div className="text-[17px] font-semibold font-mono tabular-nums text-[#F5B942] mt-0.5">
              +{result.coinsAwarded}
            </div>
          </div>
          <div className="rounded-xl bg-[#0B0E14] p-3 text-center">
            <div className="text-[11px] text-[#8A94A6]">Опыт</div>
            <div className="text-[17px] font-semibold font-mono tabular-nums text-[#00D2FF] mt-0.5">
              +{result.xpAwarded}
            </div>
          </div>
        </div>

        {result.isNewRecord && result.accepted && (
          <div className="flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#F5B942]/12 border border-[#F5B942]/35 text-[12.5px] font-semibold text-[#F5B942]">
            <Trophy className="w-4 h-4" />
            <span>Новый личный рекорд! (было {result.previousBest.toLocaleString('ru-RU')})</span>
          </div>
        )}

        {result.rejectReason && (
          <div className="rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 px-3.5 py-2.5 text-[12.5px] text-[#FCA5A5]">
            {result.rejectReason}
          </div>
        )}

        {/* Anti-cheat Verification Breakdown */}
        <div className="rounded-xl bg-[#0B0E14] border border-white/[0.06] divide-y divide-white/[0.05]">
          {result.checks.map((check) => (
            <div key={check.name} className="flex items-start justify-between gap-2.5 px-3 py-2 text-[11.5px]">
              <div className="min-w-0">
                <div className="text-[#F3F6FA] font-medium">{check.name}</div>
                <div className="text-[#8A94A6] mt-0.5">{check.detail}</div>
              </div>
              {check.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] rounded-xl bg-[#1C2332] text-[13.5px] font-medium text-[#F3F6FA] hover:bg-[#242D40] transition-colors"
          >
            В хаб
          </button>
          <button
            type="button"
            onClick={onPlayAgain}
            className="min-h-[46px] rounded-xl nexus-btn-primary text-[13.5px] font-semibold"
          >
            Еще раз
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Purchase Confirmation Modal (Coins or Telegram Stars Simulation) ─── */
interface PurchaseModalProps {
  item: ShopItem;
  context?: string;
  userCoins: number;
  userStars: number;
  onConfirmCoins: () => void;
  onConfirmStars: () => void;
  onCancel: () => void;
}

export function PurchaseModal({
  item,
  context,
  userCoins,
  userStars,
  onConfirmCoins,
  onConfirmStars,
  onCancel,
}: PurchaseModalProps) {
  const isStars = Boolean(item.price_stars);
  const price = isStars ? item.price_stars || 0 : item.price_coins || 0;
  const canAfford = isStars ? userStars >= price : userCoins >= price;
  const rarity = RARITY_META[item.rarity];

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full max-w-[440px] rounded-t-3xl sm:rounded-3xl bg-[#141923] border border-[rgba(0,210,255,0.22)] p-5 space-y-4 animate-slide-up pb-safe">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11.5px] text-[#8A94A6]">
              {context || (isStars ? 'Счет Telegram Stars (симуляция)' : 'Подтверждение покупки')}
            </div>
            <h2 className="text-[17px] font-semibold text-[#F3F6FA] mt-0.5">{item.title}</h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8A94A6] hover:text-[#F3F6FA] hover:bg-white/5"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#0B0E14] border border-white/[0.06]">
          <div
            className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${item.preview_gradient} flex items-center justify-center shrink-0 border border-white/10`}
          >
            <ItemIcon name={item.icon_name} color={item.preview_accent} className="w-8 h-8" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className={`text-[11.5px] font-medium ${rarity.textClass}`}>
              {rarity.label}
            </div>
            <p className="text-[12.5px] text-[#8A94A6] leading-snug">{item.description}</p>
          </div>
        </div>

        <div className="flex items-center justify-between text-[13px] px-1">
          <span className="text-[#8A94A6]">К оплате</span>
          <span className="flex items-center gap-1.5 font-mono font-semibold text-[#F3F6FA] tabular-nums">
            {isStars ? (
              <Star className="w-4 h-4 text-[#00D2FF] fill-[#00D2FF]/30" />
            ) : (
              <Coins className="w-4 h-4 text-[#F5B942]" />
            )}
            <span>
              {price.toLocaleString('ru-RU')} {isStars ? 'Stars' : 'монет'}
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between text-[12px] px-1 -mt-2">
          <span className="text-[#8A94A6]">Ваш баланс</span>
          <span className={`font-mono tabular-nums ${canAfford ? 'text-[#22C55E]' : 'text-[#F87171]'}`}>
            {(isStars ? userStars : userCoins).toLocaleString('ru-RU')} {isStars ? 'Stars' : 'монет'}
          </span>
        </div>

        {!canAfford && (
          <div className="text-[12px] text-[#FCA5A5] bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-xl px-3 py-2">
            Недостаточно средств для оплаты. Выберите другой товар или заработайте монеты в играх.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[46px] rounded-xl bg-[#1C2332] text-[13.5px] font-medium text-[#F3F6FA] hover:bg-[#242D40] transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={!canAfford}
            onClick={isStars ? onConfirmStars : onConfirmCoins}
            className={`min-h-[46px] rounded-xl text-[13.5px] font-semibold disabled:opacity-45 ${
              isStars ? 'nexus-btn-primary' : 'nexus-btn-gold'
            }`}
          >
            {isStars ? 'Оплатить Stars' : 'Купить'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Daily Bonus Modal ─── */
interface DailyBonusModalProps {
  state: DailyBonusState;
  onClaim: () => void;
  onClose: () => void;
}

export function DailyBonusModal({ state, onClaim, onClose }: DailyBonusModalProps) {
  const activeReward = state.rewards[(state.current_day - 1) % state.rewards.length];

  return (
    <div className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full max-w-[440px] rounded-t-3xl sm:rounded-3xl bg-[#141923] border border-[rgba(0,210,255,0.2)] p-5 space-y-4 animate-slide-up pb-safe">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#F5B942]/15 text-[#F5B942] flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#F3F6FA]">Ежедневный бонус</h2>
              <p className="text-[12px] text-[#8A94A6]">
                {state.available
                  ? `Награда за день ${state.current_day} готова`
                  : 'Сегодняшний бонус уже получен'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8A94A6] hover:text-[#F3F6FA] hover:bg-white/5"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {state.rewards.map((r) => {
            const claimed = r.day < state.current_day || (r.day === state.current_day && !state.available);
            const isToday = r.day === state.current_day && state.available;
            return (
              <div
                key={r.day}
                className={`rounded-xl p-2.5 text-center border transition-colors ${
                  r.day === 7 ? 'col-span-2 flex items-center justify-between px-3.5 text-left' : ''
                } ${
                  isToday
                    ? 'bg-[#00D2FF]/15 border-[#00D2FF]/60'
                    : claimed
                      ? 'bg-[#0B0E14]/60 border-white/[0.06] opacity-55'
                      : 'bg-[#0B0E14] border-white/[0.08]'
                }`}
              >
                <div>
                  <div className="text-[10.5px] text-[#8A94A6]">День {r.day}</div>
                  <div className="text-[14px] font-semibold font-mono tabular-nums text-[#F5B942] mt-0.5">
                    +{r.coins}
                  </div>
                </div>
                <div className="text-[10px] font-mono tabular-nums text-[#00D2FF]">
                  +{r.xp} XP
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!state.available}
          onClick={onClaim}
          className="w-full min-h-[48px] rounded-xl nexus-btn-gold text-[14px] font-semibold disabled:opacity-45"
        >
          {state.available
            ? `Забрать +${activeReward.coins} монет и +${activeReward.xp} XP`
            : 'Приходите завтра'}
        </button>
      </div>
    </div>
  );
}

/* ─── Confirm Dialog ─── */
interface ConfirmModalProps {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  title,
  description,
  confirmLabel,
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-[360px] rounded-2xl bg-[#141923] border border-[rgba(0,210,255,0.2)] p-5 space-y-4 animate-scale-in">
        <div className="space-y-1.5">
          <h3 className="text-[16px] font-semibold text-[#F3F6FA]">{title}</h3>
          <p className="text-[13px] text-[#8A94A6] leading-relaxed">{description}</p>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl bg-[#1C2332] text-[13px] font-medium text-[#F3F6FA]"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`min-h-[44px] rounded-xl text-[13px] font-semibold ${
              danger ? 'bg-[#EF4444] text-white' : 'nexus-btn-primary'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─── Toasts ─── */
export function ToastContainer({ toasts }: { toasts: HubToast[] }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed top-[66px] left-1/2 -translate-x-1/2 w-full max-w-[412px] px-3 z-[80] flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`rounded-xl px-3.5 py-2.5 backdrop-blur-md border shadow-lg animate-slide-up ${
            toast.kind === 'error'
              ? 'bg-[#2A1418]/95 border-[#EF4444]/40 text-[#FECACA]'
              : toast.kind === 'success'
                ? 'bg-[#0F2420]/95 border-[#22C55E]/35 text-[#DCFCE7]'
                : toast.kind === 'warning'
                  ? 'bg-[#2A2010]/95 border-[#F5B942]/40 text-[#FEF3C7]'
                  : 'bg-[#141923]/95 border-[#00D2FF]/35 text-[#F3F6FA]'
          }`}
        >
          <div className="text-[12.5px] font-semibold leading-tight">{toast.title}</div>
          {toast.subtitle && (
            <div className="text-[11px] opacity-80 mt-0.5 leading-snug">{toast.subtitle}</div>
          )}
        </div>
      ))}
    </div>
  );
}
