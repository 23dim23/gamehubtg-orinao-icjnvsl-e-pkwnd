import { useMemo, useState } from 'react';
import { Clock, Gamepad2, ShieldCheck, Trophy, Wallet } from 'lucide-react';
import { GameGenre, GameRecord } from '../types';
import { GameCover } from '../components/GameCover';

interface CatalogPageProps {
  games: GameRecord[];
  onPlayGame: (game: GameRecord) => void;
  onNotifyComingSoon: (game: GameRecord) => void;
}

const GENRE_FILTERS: { id: GameGenre; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'puzzle', label: 'Головоломки' },
  { id: 'arcade', label: 'Аркады' },
  { id: 'stealth', label: 'Стелс' },
];

const HUB_HIGHLIGHTS = [
  {
    icon: Wallet,
    title: 'Единый баланс',
    subtitle: 'Монеты и скины сразу во всех играх',
    accent: 'text-[#F5B942]',
    bg: 'bg-[#F5B942]/12',
  },
  {
    icon: ShieldCheck,
    title: 'Вход по Telegram ID',
    subtitle: 'Без паролей и лишних регистраций',
    accent: 'text-[#00D2FF]',
    bg: 'bg-[#00D2FF]/12',
  },
  {
    icon: Trophy,
    title: 'Общий рейтинг',
    subtitle: 'Рекорды, XP и достижения в одном месте',
    accent: 'text-[#60A5FA]',
    bg: 'bg-[#2563EB]/18',
  },
];

export function CatalogPage({ games, onPlayGame, onNotifyComingSoon }: CatalogPageProps) {
  const [selectedGenre, setSelectedGenre] = useState<GameGenre>('all');

  const filteredGames = useMemo(() => {
    if (selectedGenre === 'all') return games;
    if (selectedGenre === 'coming_soon') {
      return games.filter((g) => g.status === 'coming_soon');
    }
    return games.filter((g) => g.genre === selectedGenre);
  }, [games, selectedGenre]);

  return (
    <div className="px-3.5 pt-3.5 pb-6 space-y-5">
      {/* Brand Row */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1
            className="text-[20px] font-bold tracking-tight text-[#F3F6FA] leading-none"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            NEXUS <span className="text-[#00D2FF]">PLAY</span>
          </h1>
          <p className="text-[12px] text-[#8A94A6] mt-1">
            Игровая платформа в Telegram
          </p>
        </div>

        <div className="text-[11.5px] font-mono text-[#8A94A6] shrink-0">
          Игр: {games.length}
        </div>
      </div>

      {/* Platform Advantages Placeholder Banner */}
      <section
        aria-label="Преимущества NEXUS PLAY"
        className="relative rounded-2xl overflow-hidden border border-[rgba(0,210,255,0.22)] bg-[#141923] p-4 shadow-xl shadow-black/35"
      >
        <div
          className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[#00D2FF]/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-14 -left-10 w-40 h-40 rounded-full bg-[#2563EB]/18 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative space-y-3.5">
          <div className="space-y-1">
            <div className="text-[11px] font-mono uppercase tracking-[0.12em] text-[#00D2FF]">
              Игровой хаб
            </div>
            <h2
              className="text-[18px] font-bold text-[#F3F6FA] leading-tight text-balance"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Один хаб — все игры
            </h2>
          </div>

          <div className="space-y-2">
            {HUB_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-xl ${item.bg} ${item.accent} flex items-center justify-center shrink-0`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#F3F6FA] leading-tight">
                      {item.title}
                    </div>
                    <div className="text-[11.5px] text-[#8A94A6] leading-snug">
                      {item.subtitle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Genre Filter Tabs */}
      {games.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 pb-0.5">
          {GENRE_FILTERS.map((filter) => {
            const active = selectedGenre === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setSelectedGenre(filter.id)}
                className={`h-9 px-3.5 rounded-xl text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? 'bg-[#00D2FF]/15 text-[#00D2FF] border-[#00D2FF]/45'
                    : 'bg-[#141923] text-[#8A94A6] border-transparent hover:text-[#F3F6FA]'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Game Grid (2 Columns) */}
      {filteredGames.length > 0 ? (
        <section aria-label="Каталог игр" className="grid grid-cols-2 gap-3">
          {filteredGames.map((game) => {
            const isComingSoon = game.status === 'coming_soon';

            return (
              <button
                key={game.game_id}
                type="button"
                onClick={() => (isComingSoon ? onNotifyComingSoon(game) : onPlayGame(game))}
                className="group text-left rounded-2xl overflow-hidden nexus-card nexus-card-hover flex flex-col focus-visible:outline-2 focus-visible:outline-[#00D2FF]"
              >
                <div className="relative w-full aspect-square overflow-hidden bg-[#0F131C]">
                  <GameCover game={game} variant="card" />
                  <div
                    className={`absolute inset-0 bg-gradient-to-t from-[#141923] via-transparent to-transparent ${
                      isComingSoon ? 'opacity-90' : 'opacity-70'
                    }`}
                  />
                  {isComingSoon && (
                    <div className="absolute inset-0 bg-[#0B0E14]/45 flex items-center justify-center">
                      <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#F3F6FA] bg-[#0B0E14]/85 px-3 py-1.5 rounded-lg border border-white/15">
                        <Clock className="w-3.5 h-3.5 text-[#F5B942]" />
                        Скоро
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5 w-full">
                  <div className="space-y-0.5">
                    <div className="text-[13.5px] font-semibold text-[#F3F6FA] leading-snug line-clamp-1">
                      {game.title}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#8A94A6]">
                      <span>{game.genre_label}</span>
                    </div>
                  </div>

                  <div className="pt-1 flex items-center justify-between text-[11.5px]">
                    <span
                      className={
                        isComingSoon
                          ? 'text-[#8A94A6] font-medium'
                          : 'text-[#00D2FF] font-semibold'
                      }
                    >
                      {isComingSoon ? 'В разработке' : 'Играть'}
                    </span>
                    {!isComingSoon && (
                      <span className="font-mono text-[10.5px] text-[#8A94A6]">v{game.version}</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </section>
      ) : (
        <div className="nexus-card rounded-2xl p-7 text-center space-y-2">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[#00D2FF]/12 text-[#00D2FF] flex items-center justify-center">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div className="text-[14px] font-semibold text-[#F3F6FA]">
            Пока нет подключённых игр
          </div>
          <p className="text-[12px] text-[#8A94A6] leading-snug">
            Добавь первую игру через Профиль → Подключение игр и SDK.
          </p>
        </div>
      )}
    </div>
  );
}
