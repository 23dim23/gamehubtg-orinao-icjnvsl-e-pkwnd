import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Gamepad2,
  Play,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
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

const CAROUSEL_INTERVAL_MS = 4800;

export function CatalogPage({ games, onPlayGame, onNotifyComingSoon }: CatalogPageProps) {
  const [selectedGenre, setSelectedGenre] = useState<GameGenre>('all');
  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const heroGames = useMemo(
    () => games.filter((g) => g.status !== 'coming_soon'),
    [games],
  );

  const safeSlideIndex = heroGames.length > 0 ? activeSlide % heroGames.length : 0;

  useEffect(() => {
    if (heroGames.length <= 1 || carouselPaused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % heroGames.length);
    }, CAROUSEL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [heroGames.length, carouselPaused]);

  const filteredGames = useMemo(() => {
    if (selectedGenre === 'all') return games;
    if (selectedGenre === 'coming_soon') {
      return games.filter((g) => g.status === 'coming_soon');
    }
    return games.filter((g) => g.genre === selectedGenre);
  }, [games, selectedGenre]);

  const handlePrevSlide = () => {
    if (heroGames.length <= 1) return;
    setActiveSlide((prev) => (prev - 1 + heroGames.length) % heroGames.length);
  };

  const handleNextSlide = () => {
    if (heroGames.length <= 1) return;
    setActiveSlide((prev) => (prev + 1) % heroGames.length);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    setCarouselPaused(true);
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    const endX = e.changedTouches[0]?.clientX ?? null;
    touchStartX.current = null;
    setCarouselPaused(false);
    if (startX === null || endX === null) return;
    const delta = endX - startX;
    if (delta > 40) handlePrevSlide();
    else if (delta < -40) handleNextSlide();
  };

  const activeHeroGame = heroGames[safeSlideIndex];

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

      {/* Auto-rotating Hero Banner Carousel of Connected Games */}
      {activeHeroGame ? (
        <section
          aria-label="Рекомендуемые игры"
          onMouseEnter={() => setCarouselPaused(true)}
          onMouseLeave={() => setCarouselPaused(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="relative rounded-2xl overflow-hidden border border-[rgba(0,210,255,0.25)] bg-[#141923] shadow-xl shadow-black/45 h-[196px]"
        >
          {/* Crossfading background slides */}
          {heroGames.map((g, idx) => (
            <div
              key={g.game_id}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                idx === safeSlideIndex ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.03] pointer-events-none'
              }`}
              style={{ transitionProperty: 'opacity, transform' }}
            >
              <GameCover game={g} variant="hero" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E14] via-[#0B0E14]/55 to-[#0B0E14]/10" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E14]/85 via-[#0B0E14]/35 to-transparent" />
            </div>
          ))}

          {/* Top Bar inside banner: Online counter (only when > 0) + Arrows */}
          <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10">
            <div className="flex items-center gap-2">
              <span className="text-[10.5px] font-mono uppercase tracking-[0.1em] text-[#00D2FF] bg-[#0B0E14]/70 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-[#00D2FF]/30">
                {activeHeroGame.genre_label}
              </span>
              {activeHeroGame.online_count > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-[#F3F6FA] bg-[#0B0E14]/75 backdrop-blur-sm px-2 py-1 rounded-lg border border-[#22C55E]/40">
                  <Users className="w-3 h-3 text-[#22C55E]" />
                  {activeHeroGame.online_count}
                </span>
              )}
            </div>

            {heroGames.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevSlide}
                  aria-label="Предыдущий баннер"
                  className="w-7 h-7 rounded-lg bg-[#0B0E14]/65 backdrop-blur-sm border border-white/15 flex items-center justify-center text-[#F3F6FA]/85 hover:text-[#00D2FF] hover:border-[#00D2FF]/45 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNextSlide}
                  aria-label="Следующий баннер"
                  className="w-7 h-7 rounded-lg bg-[#0B0E14]/65 backdrop-blur-sm border border-white/15 flex items-center justify-center text-[#F3F6FA]/85 hover:text-[#00D2FF] hover:border-[#00D2FF]/45 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Bottom Content Overlay */}
          <div className="absolute inset-x-3.5 bottom-3 z-10 flex items-end justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <h2
                className="text-[17.5px] font-bold text-[#F3F6FA] leading-tight line-clamp-1 drop-shadow"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {activeHeroGame.title}
              </h2>
              <p className="text-[11.5px] text-[#C8D0DD] leading-snug line-clamp-2">
                {activeHeroGame.description}
              </p>

              {/* Carousel dots */}
              {heroGames.length > 1 && (
                <div className="flex items-center gap-1.5 pt-1">
                  {heroGames.map((g, idx) => (
                    <button
                      key={g.game_id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Показать ${g.title}`}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        idx === safeSlideIndex
                          ? 'w-5 bg-[#00D2FF]'
                          : 'w-1.5 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onPlayGame(activeHeroGame)}
              className="shrink-0 h-10 px-4 rounded-xl nexus-btn-primary text-[12.5px] font-semibold flex items-center gap-1.5 shadow-lg shadow-[#00D2FF]/20"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Играть</span>
            </button>
          </div>
        </section>
      ) : (
        /* Platform Advantages Placeholder Banner (shown only when catalog is empty) */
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
      )}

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
                  {/* Online badge shown strictly when online_count > 0 */}
                  {!isComingSoon && game.online_count > 0 && (
                    <div className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-[#0B0E14]/80 backdrop-blur-sm border border-[#22C55E]/40 px-2 py-0.5 text-[10.5px] font-mono font-semibold text-[#F3F6FA]">
                      <Users className="w-3 h-3 text-[#22C55E]" />
                      <span>{game.online_count}</span>
                    </div>
                  )}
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
