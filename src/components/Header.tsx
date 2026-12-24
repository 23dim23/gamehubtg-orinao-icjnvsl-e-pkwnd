import { Coins, Gift, Star } from 'lucide-react';
import { UserProfile } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';

interface HeaderProps {
  user: UserProfile;
  frameClass: string;
  dailyAvailable: boolean;
  onOpenDaily: () => void;
  onOpenProfile: () => void;
  onOpenStarsShop: () => void;
}

export function Header({
  user,
  frameClass,
  dailyAvailable,
  onOpenDaily,
  onOpenProfile,
  onOpenStarsShop,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 w-full nexus-glass border-b border-[rgba(0,210,255,0.12)] pt-safe">
      <div className="flex items-center justify-between gap-2 px-3.5 h-[56px]">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex items-center gap-2.5 min-w-0 min-h-[44px] text-left rounded-xl pr-1.5 transition-opacity hover:opacity-90 active:opacity-75"
          aria-label="Открыть профиль"
        >
          <AvatarWithFrame src={user.avatar_url} name={user.first_name} frameClass={frameClass} size="sm" />
          <div className="min-w-0 leading-tight">
            <div className="text-[13.5px] font-semibold text-[#F3F6FA] truncate max-w-[104px]">
              {user.first_name}
            </div>
            <div className="text-[11px] text-[#8A94A6] tabular-nums whitespace-nowrap">
              Ур. {user.level}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#141923] border border-[rgba(245,185,66,0.22)]"
            title="Баланс монет"
          >
            <Coins className="w-3.5 h-3.5 text-[#F5B942] shrink-0" />
            <span className="text-[12.5px] font-semibold text-[#F3F6FA] font-mono tabular-nums whitespace-nowrap">
              {user.coins.toLocaleString('ru-RU')}
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenStarsShop}
            className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#141923] border border-[rgba(0,210,255,0.2)] transition-colors hover:border-[#00D2FF]/50 active:scale-95"
            title="Баланс Stars"
          >
            <Star className="w-3.5 h-3.5 text-[#00D2FF] fill-[#00D2FF]/25 shrink-0" />
            <span className="text-[12.5px] font-semibold text-[#F3F6FA] font-mono tabular-nums whitespace-nowrap">
              {user.stars.toLocaleString('ru-RU')}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenDaily}
            className={`relative flex items-center justify-center w-9 h-9 rounded-lg border transition-all active:scale-95 ${
              dailyAvailable
                ? 'bg-[#00D2FF]/15 border-[#00D2FF]/50 text-[#00D2FF]'
                : 'bg-[#141923] border-[rgba(0,210,255,0.14)] text-[#8A94A6]'
            }`}
            aria-label="Ежедневный бонус"
            title="Ежедневный бонус"
          >
            <Gift className="w-[18px] h-[18px]" />
            {dailyAvailable && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#F5B942] ring-2 ring-[#0B0E14]" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
