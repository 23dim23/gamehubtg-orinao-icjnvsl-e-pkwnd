import { Crown, Trophy } from 'lucide-react';
import { LeaderboardEntry, LeaderboardScope } from '../types';
import { AvatarWithFrame } from '../components/AvatarWithFrame';

interface LeaderboardPageProps {
  scope: LeaderboardScope;
  entries: LeaderboardEntry[];
  currentUser: LeaderboardEntry;
  isCloudLive?: boolean;
  onScopeChange: (scope: LeaderboardScope) => void;
}

const SCOPE_TABS: { id: LeaderboardScope; label: string }[] = [
  { id: 'global', label: 'Общий (XP)' },
  { id: 'g2048', label: '2048' },
];

export function LeaderboardPage({
  scope,
  entries,
  currentUser,
  isCloudLive = false,
  onScopeChange,
}: LeaderboardPageProps) {
  const unit = scope === 'global' ? 'XP' : 'очк.';
  const rankedEntries = entries.filter((e) => e.score > 0);
  const topThree = rankedEntries.slice(0, 3);
  const podiumOrder = [topThree[1], topThree[0], topThree[2]].filter(Boolean);

  return (
    <div className="px-3.5 pt-3.5 pb-24 space-y-4">
      <div>
        <h1
          className="text-[19px] font-bold text-[#F3F6FA]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Рейтинг
        </h1>
        <p className="text-[12px] text-[#8A94A6] mt-0.5">
          {isCloudLive ? 'Облачный рейтинг игроков (Cloudflare D1)' : 'Рейтинг по опыту и рекордам игр'}
        </p>
      </div>

      {/* Scope Switcher */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#141923] border border-[rgba(0,210,255,0.14)]">
        {SCOPE_TABS.map((tab) => {
          const active = scope === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onScopeChange(tab.id)}
              className={`h-9 rounded-lg text-[12px] font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#00D2FF]/15 text-[#00D2FF]'
                  : 'text-[#8A94A6] hover:text-[#F3F6FA]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {rankedEntries.length === 0 ? (
        <div className="nexus-card rounded-2xl p-8 text-center space-y-2.5">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#00D2FF]/12 text-[#00D2FF] flex items-center justify-center">
            <Trophy className="w-6 h-6" />
          </div>
          <div className="text-[14.5px] font-semibold text-[#F3F6FA]">
            Пока нет рекордов
          </div>
          <p className="text-[12px] text-[#8A94A6] leading-relaxed max-w-[260px] mx-auto">
            Сыграйте первую партию в 2048 — здесь появятся реальные результаты игроков.
          </p>
        </div>
      ) : (
        <>
          {/* Top 3 Podium */}
          {topThree.length === 3 && (
            <div className="grid grid-cols-3 items-end gap-2 pt-3 pb-1">
              {podiumOrder.map((player) => {
                const isFirst = player.rank === 1;
                return (
                  <div
                    key={player.user_id}
                    className={`nexus-card rounded-2xl p-2.5 text-center flex flex-col items-center gap-1.5 ${
                      isFirst ? 'pb-4 border-[#F5B942]/45 bg-[#181D27]' : 'pb-3'
                    } ${player.is_current_user ? 'ring-1 ring-[#00D2FF]/60' : ''}`}
                  >
                    <div className="relative">
                      {isFirst && (
                        <Crown className="w-4 h-4 text-[#F5B942] fill-[#F5B942]/30 mx-auto mb-1" />
                      )}
                      <AvatarWithFrame
                        src={player.avatar_url}
                        name={player.name}
                        frameClass={player.frame_class}
                        size={isFirst ? 'lg' : 'md'}
                      />
                      <span
                        className={`absolute -bottom-1 left-1/2 -translate-x-1/2 text-[10px] font-bold font-mono px-1.5 py-0.5 rounded-md ${
                          isFirst
                            ? 'bg-[#F5B942] text-[#1A1205]'
                            : 'bg-[#1F2736] text-[#F3F6FA] border border-white/15'
                        }`}
                      >
                        #{player.rank}
                      </span>
                    </div>

                    <div className="w-full pt-1">
                      <div className="text-[12px] font-semibold text-[#F3F6FA] truncate">
                        {player.name}
                      </div>
                      <div
                        className={`text-[12px] font-mono font-semibold tabular-nums mt-0.5 ${
                          isFirst ? 'text-[#F5B942]' : 'text-[#00D2FF]'
                        }`}
                      >
                        {player.score.toLocaleString('ru-RU')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Ranked List */}
          <div className="nexus-card rounded-2xl divide-y divide-white/[0.06] overflow-hidden">
            {rankedEntries.map((entry) => (
              <div
                key={entry.user_id}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-[56px] ${
                  entry.is_current_user ? 'bg-[#00D2FF]/10' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 text-center text-[13px] font-mono font-semibold tabular-nums shrink-0 ${
                      entry.rank === 1
                        ? 'text-[#F5B942]'
                        : entry.rank <= 3
                          ? 'text-[#00D2FF]'
                          : 'text-[#8A94A6]'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <AvatarWithFrame
                    src={entry.avatar_url}
                    name={entry.name}
                    frameClass={entry.frame_class}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#F3F6FA] truncate">
                      {entry.name}
                      {entry.is_current_user && (
                        <span className="ml-1.5 text-[11px] font-normal text-[#00D2FF]">(вы)</span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#8A94A6] truncate">@{entry.username}</div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-[13.5px] font-mono font-semibold tabular-nums text-[#F3F6FA]">
                    {entry.score.toLocaleString('ru-RU')}
                  </div>
                  <div className="text-[10.5px] text-[#8A94A6]">{unit}</div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Pinned Current Player Bar */}
      {currentUser.score > 0 && (
        <div className="fixed bottom-[68px] left-1/2 -translate-x-1/2 w-full max-w-[440px] px-3.5 z-20 pointer-events-none">
          <div className="pointer-events-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl nexus-surface-glass border border-[#00D2FF]/45 shadow-lg shadow-black/50">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-[13px] font-mono font-bold text-[#00D2FF] tabular-nums shrink-0">
                #{currentUser.rank}
              </span>
              <AvatarWithFrame
                src={currentUser.avatar_url}
                name={currentUser.name}
                frameClass={currentUser.frame_class}
                size="xs"
              />
              <div className="min-w-0 leading-tight">
                <div className="text-[13px] font-semibold text-[#F3F6FA] truncate">
                  Ваша позиция · {currentUser.name}
                </div>
                <div className="text-[11px] text-[#8A94A6]">
                  {scope === 'global' ? 'Общий рейтинг' : '2048'}
                </div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[14px] font-mono font-bold text-[#F5B942] tabular-nums">
                {currentUser.score.toLocaleString('ru-RU')}
              </div>
              <div className="text-[10px] text-[#8A94A6]">{unit}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
