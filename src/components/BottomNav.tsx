import { Gamepad2, ShoppingBag, Trophy, User } from 'lucide-react';
import { TabId } from '../types';

interface BottomNavProps {
  activeTab: TabId;
  onChange: (tab: TabId) => void;
}

const NAV_ITEMS: { id: TabId; label: string; Icon: typeof Gamepad2 }[] = [
  { id: 'games', label: 'Игры', Icon: Gamepad2 },
  { id: 'shop', label: 'Магазин', Icon: ShoppingBag },
  { id: 'leaderboard', label: 'Топ', Icon: Trophy },
  { id: 'profile', label: 'Профиль', Icon: User },
];

export function BottomNav({ activeTab, onChange }: BottomNavProps) {
  return (
    <nav
      aria-label="Основная навигация"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[440px] z-30 nexus-glass border-t border-[rgba(0,210,255,0.14)] pb-safe"
    >
      <div className="grid grid-cols-4 h-[60px] px-2">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors active:scale-95 ${
                isActive ? 'text-[#00D2FF]' : 'text-[#8A94A6] hover:text-[#F3F6FA]'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-[#00D2FF]" />
              )}
              <Icon className="w-[21px] h-[21px]" strokeWidth={isActive ? 2.2 : 1.8} />
              <span className="text-[11px] font-medium whitespace-nowrap leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
