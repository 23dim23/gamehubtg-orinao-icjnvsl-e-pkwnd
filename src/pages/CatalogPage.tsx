import { useEffect, useMemo, useState } from 'react';
import { Clock, Play, Users } from 'lucide-react';
import { GameGenre, GameRecord } from '../types';
import { GameCover } from '../components/GameCover';

interface CatalogPageProps {
  games: GameRecord[];
  onPlayGame: (game: GameRecord) => void;
  onNotifyComingSoon: (game: GameRecord) => void;
}

const GENRE_FILTERS: { id: GameGenre; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'stealth', label: 'Стелс' },
  { id: 'puzzle', label: 'Головоломки' },
  { id: 'arcade', label: 'Аркады' },
  { id: 'coming_soon', label: 'Скоро' },
];

export function CatalogPage({ games, onPlayGame, onNotifyComingSoon }: CatalogPageProps) {
  const [selectedGenre, setSelectedGenre] = useState<GameGenre>('all');
  const [onlineJitter, setOnlineJitter] = useState<Record<string, number>>({});

  // Subtle live online fluctuation for active games
  useEffect(() => {
    const timer = window.setInterval(() => {
      setOnlineJitter((prev) => {
        const next = { ...prev };
        for (const g of games) {
          if (g.status === 'active') {
            const delta = Math.floor(Math.random() * 19) - 9;
            next[g.game_id] = Math.max(-45, Math.min(85, (prev[g.game_id] || 0) + delta));
          }
        }
        return next;
      });
    }, 3600);
    return () => window.clearInterval(timer);
  }, [games]);

  const featuredGame = useMemo(
    () => games.find((g) => g.is_featured) || games[0],
    [games],
  );

  const totalOnline = useMemo(() => {
    return games.reduce((sum, g) => {
      if (g.status !== 'active') return sum;
      return sum + Math.max(0, g.online_count + (onlineJitter[g.game_id] || 0));
    }, 0);
  }, [games, onlineJitter]);

  const filteredGames = useMemo(() => {
    if (selectedGenre === 'all') return games;
    if (selectedGenre === 'coming_soon') {
      return games.filter((g) => g.status === 'coming_soon');
    }
    return games.filter((g) => g.genre === selectedGenre);
  }, [games, selectedGenre]);

  return (
    <div className="px-3.5 pt-3.5 pb-6 space-y-5">
      {/* Brand Row & Live Online */}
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

        <div className="flex items-center gap-1.5 text-[12px] text-[#8A94A6] shrink-0">
          <Users className="w-3.5 h-3.5 text-[#00D2FF]" />
          <span className="font-mono font-semibold text-[#F3F6FA] tabular-nums">
            {totalOnline.toLocaleString('ru-RU')}
          </span>
          <span>онлайн</span>
        </div>
      </div>

      {/* Featured Hero Banner */}
      {featuredGame && (
        <section
          aria-label="Флагманская игра"
          className="relative rounded-2xl overflow-hidden nexus-card h-[212px] shadow-xl shadow-black/35"
        >
          <GameCover game={featuredGame} variant="hero" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/55 to-transparent" />
          <div className="absolute inset-x-4 bottom-4 space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#F5B942]">
                <span>{featuredGame.badge || 'Хит'}</span>
                <span className="text-white/30" aria-hidden="true">·</span>
                <span className="text-[#00D2FF] font-mono tabular-nums">
                  {(featuredGame.online_count + (onlineJitter[featuredGame.game_id] || 0)).toLocaleString('ru-RU')} в игре
                </span>
              </div>
              <h2
                className="text-[19px] font-bold text-[#F3F6FA] leading-tight text-balance"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {featuredGame.title}
              </h2>
              <p className="text-[12px] text-[#C8D0DD] line-clamp-2 max-w-[92%] leading-snug">
                {featuredGame.description}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-0.5">
              <button
                type="button"
                onClick={() => onPlayGame(featuredGame)}
                className="flex items-center justify-center gap-2 h-11 px-6 rounded-xl nexus-btn-primary text-[13.5px] font-semibold whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Играть</span>
              </button>
              <span className="text-[11.5px] text-[#8A94A6] font-mono">
                v{featuredGame.version} · {featuredGame.genre_label}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Genre Filter Tabs */}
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

      {/* Game Grid (2 Columns) */}
      <section aria-label="Каталог игр" className="grid grid-cols-2 gap-3">
        {filteredGames.map((game) => {
          const isComingSoon = game.status === 'coming_soon';
          const liveCount = Math.max(0, game.online_count + (onlineJitter[game.game_id] || 0));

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
                    {!isComingSoon && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#00D2FF]">
                          {liveCount.toLocaleString('ru-RU')}
                        </span>
                      </>
                    )}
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

      {filteredGames.length === 0 && (
        <div className="py-10 text-center text-[13px] text-[#8A94A6]">
          В этой категории пока нет игр.
        </div>
      )}
    </div>
  );
}
