import { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { GameGenre, GameRecord } from '../types';
import { copyToClipboard } from '../services/telegram';
import { GAME_HEADERS_SNIPPET, HUB_DOMAIN } from '../config/hub';

interface GameConnectModalProps {
  games: GameRecord[];
  onSaveUrl: (gameId: string, url: string, coverUrl?: string) => { ok: boolean; error?: string };
  onAddCustomGame: (input: {
    title: string;
    description: string;
    genre: Exclude<GameGenre, 'all' | 'coming_soon'>;
    entryUrl: string;
    coverUrl?: string;
  }) => { ok: boolean; error?: string };
  onRemoveCustomGame: (gameId: string) => void;
  onClose: () => void;
  onNotify: (title: string, subtitle?: string, kind?: 'info' | 'success' | 'error') => void;
}

const SDK_PROMPT_SNIPPET = `Подключи игру к хабу NEXUS PLAY по протоколу HUB_BRIDGE_V1 (window.parent.postMessage):
1. Конверт: { protocol: "HUB_BRIDGE_V1", type, requestId, payload }
2. При старте игры отправь GAME_READY: { gameId, version }
3. Слушай GAME_INIT от хаба: { sessionToken, gameId, user: { id, username, avatarUrl, equippedSkins }, locale, soundEnabled, theme, gameState }
   (в gameState лежит сохранённый в облако прогресс игрока или null — восстанови из него уровень, тему, открытые предметы)
4. Во время игры отправляй:
   - GAME_HEARTBEAT (раз в 15 сек): { sessionToken }
   - SAVE_GAME_STATE (не чаще раза в 1–2 сек, до 16 КБ JSON): { state: { ... } }
   - GAME_FINISH: { sessionToken, score, result: "win" | "loss", durationSec, telemetry }
   - REQUEST_PURCHASE: { itemId, context }
   - UNLOCK_ACHIEVEMENT: { achievementId }
   - GAME_ERROR: { code, message }
5. Слушай от хаба: HUB_PAUSE, HUB_RESUME, AUDIO_TOGGLE, GAME_STATE_SAVED, GAME_STATE_ERROR, PURCHASE_GRANTED, PURCHASE_FAILED, ACHIEVEMENT_UNLOCKED.
Если игра открыта вне iframe (локально), работай в автономном режиме и дублируй state в localStorage.`;

export function GameConnectModal({
  games,
  onSaveUrl,
  onAddCustomGame,
  onRemoveCustomGame,
  onClose,
  onNotify,
}: GameConnectModalProps) {
  const [tab, setTab] = useState<'links' | 'add' | 'sdk'>('links');
  const [draftUrls, setDraftUrls] = useState<Record<string, string>>(() =>
    games.reduce<Record<string, string>>((acc, g) => {
      acc[g.game_id] = g.entry_url;
      return acc;
    }, {}),
  );
  const [draftCovers, setDraftCovers] = useState<Record<string, string>>(() =>
    games.reduce<Record<string, string>>((acc, g) => {
      acc[g.game_id] = g.cover_image || '';
      return acc;
    }, {}),
  );
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newGenre, setNewGenre] = useState<Exclude<GameGenre, 'all' | 'coming_soon'>>('stealth');
  const [newUrl, setNewUrl] = useState('');
  const [newCoverUrl, setNewCoverUrl] = useState('');
  const [copiedSdk, setCopiedSdk] = useState(false);
  const [copiedHeaders, setCopiedHeaders] = useState(false);

  const handleSave = (game: GameRecord) => {
    const val = draftUrls[game.game_id] ?? '';
    const coverVal = draftCovers[game.game_id] ?? '';
    const res = onSaveUrl(game.game_id, val, coverVal);
    if (res.ok) {
      onNotify(
        val.trim() ? `Настройки «${game.title}» сохранены` : `«${game.title}» переведена в Demo-режим`,
        val.trim() ? 'Ссылка и обложка обновлены' : 'Включен встроенный эмулятор протокола',
        'success',
      );
    } else {
      onNotify('Ошибка сохранения', res.error, 'error');
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onAddCustomGame({
      title: newTitle,
      description: newDesc,
      genre: newGenre,
      entryUrl: newUrl,
      coverUrl: newCoverUrl,
    });
    if (res.ok) {
      onNotify(`Игра «${newTitle.trim()}» добавлена`, 'Она уже появилась в каталоге', 'success');
      setNewTitle('');
      setNewDesc('');
      setNewUrl('');
      setNewCoverUrl('');
      setTab('links');
    } else {
      onNotify('Ошибка добавления', res.error, 'error');
    }
  };

  const handleCopySdk = async () => {
    await copyToClipboard(SDK_PROMPT_SNIPPET);
    setCopiedSdk(true);
    onNotify('Спецификация скопирована', 'Вставьте ее в чат разработки игры', 'success');
    window.setTimeout(() => setCopiedSdk(false), 1800);
  };

  const handleCopyHeaders = async () => {
    await copyToClipboard(GAME_HEADERS_SNIPPET);
    setCopiedHeaders(true);
    onNotify('Правило _headers скопировано', `Домен хаба: ${HUB_DOMAIN}`, 'success');
    window.setTimeout(() => setCopiedHeaders(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4 animate-fade-in">
      <div className="w-full max-w-[440px] max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#141923] border border-[rgba(0,210,255,0.22)] overflow-hidden animate-slide-up pb-safe">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-white/[0.06]">
          <div>
            <h2 className="text-[16.5px] font-semibold text-[#F3F6FA]">Подключение игр и SDK</h2>
            <p className="text-[12px] text-[#8A94A6] mt-0.5">
              Прямые ссылки Cloudflare Pages и контракт моста
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-[#8A94A6] hover:text-[#F3F6FA] hover:bg-white/5 shrink-0"
            aria-label="Закрыть"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="grid grid-cols-3 gap-1 p-1 mx-4 mt-3 rounded-xl bg-[#0B0E14] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => setTab('links')}
            className={`h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1 transition-colors ${
              tab === 'links' ? 'bg-[#00D2FF]/15 text-[#00D2FF]' : 'text-[#8A94A6]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Ссылки</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('add')}
            className={`h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1 transition-colors ${
              tab === 'add' ? 'bg-[#00D2FF]/15 text-[#00D2FF]' : 'text-[#8A94A6]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Добавить</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('sdk')}
            className={`h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1 transition-colors ${
              tab === 'sdk' ? 'bg-[#00D2FF]/15 text-[#00D2FF]' : 'text-[#8A94A6]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Контракт</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
          {tab === 'links' && (
            <div className="space-y-3">
              {games.map((game) => {
                const isCustom = game.game_id.startsWith('ext_');
                const currentVal = draftUrls[game.game_id] ?? game.entry_url;
                const currentCover = draftCovers[game.game_id] ?? (game.cover_image || '');
                const isLive = Boolean(game.entry_url.trim());
                return (
                  <div
                    key={game.game_id}
                    className="rounded-xl bg-[#0B0E14] border border-white/[0.08] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#F3F6FA] truncate">
                          {game.title}
                        </div>
                        <div className="text-[10.5px] font-mono text-[#8A94A6]">
                          {game.game_id} · {isLive ? 'live URL' : 'demo эмулятор'}
                        </div>
                      </div>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveCustomGame(game.game_id);
                            onNotify(`«${game.title}» удалена`, undefined, 'info');
                          }}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#FCA5A5] hover:bg-[#EF4444]/15 shrink-0"
                          aria-label="Удалить игру"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <input
                        type="url"
                        value={currentVal}
                        onChange={(e) =>
                          setDraftUrls((prev) => ({ ...prev, [game.game_id]: e.target.value }))
                        }
                        placeholder="https://my-game.workers.dev"
                        className="w-full h-9 px-2.5 rounded-lg bg-[#141923] border border-white/10 text-[12px] text-[#F3F6FA] placeholder:text-[#8A94A6]/60 font-mono focus:outline-none focus:border-[#00D2FF]"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={currentCover}
                          onChange={(e) =>
                            setDraftCovers((prev) => ({ ...prev, [game.game_id]: e.target.value }))
                          }
                          placeholder="Обложка (URL https:// или /assets/...)"
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-[#141923] border border-white/10 text-[11.5px] text-[#F3F6FA] placeholder:text-[#8A94A6]/60 font-mono focus:outline-none focus:border-[#00D2FF]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSave(game)}
                          className="h-9 px-3 rounded-lg bg-[#00D2FF]/15 border border-[#00D2FF]/45 text-[12px] font-semibold text-[#00D2FF] shrink-0"
                        >
                          Сохранить
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'add' && (
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[12px] text-[#8A94A6]">Название игры</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Например: Как достать соседа (Beta)"
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-white/10 text-[13px] text-[#F3F6FA] focus:outline-none focus:border-[#00D2FF]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A94A6]">Прямая ссылка (Cloudflare Workers / Pages)</label>
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://my-game.workers.dev"
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-white/10 text-[12.5px] font-mono text-[#F3F6FA] focus:outline-none focus:border-[#00D2FF]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A94A6]">Обложка / баннер (необязательно)</label>
                <input
                  type="text"
                  value={newCoverUrl}
                  onChange={(e) => setNewCoverUrl(e.target.value)}
                  placeholder="https://.../cover.jpg или /assets/games/..."
                  className="w-full h-10 px-3 rounded-xl bg-[#0B0E14] border border-white/10 text-[12px] font-mono text-[#F3F6FA] focus:outline-none focus:border-[#00D2FF]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A94A6]">Жанр</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['stealth', 'Стелс'],
                      ['puzzle', 'Головоломки'],
                      ['arcade', 'Аркады'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setNewGenre(id)}
                      className={`h-9 rounded-lg text-[12px] font-medium border ${
                        newGenre === id
                          ? 'bg-[#00D2FF]/15 text-[#00D2FF] border-[#00D2FF]/45'
                          : 'bg-[#0B0E14] text-[#8A94A6] border-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-[#8A94A6]">Короткое описание</label>
                <textarea
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  rows={2}
                  placeholder="Опишите жанр и цель игры"
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0E14] border border-white/10 text-[12.5px] text-[#F3F6FA] focus:outline-none focus:border-[#00D2FF] resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl nexus-btn-primary text-[13.5px] font-semibold flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Подключить игру в каталог</span>
              </button>
            </form>
          )}

          {tab === 'sdk' && (
            <div className="space-y-3">
              <p className="text-[12px] text-[#8A94A6] leading-relaxed">
                Скопируйте этот блок и вставьте его в отдельный чат, где разрабатывается игра. Тогда игра на своей ссылке сразу совместима с балансом, покупками и достижениями хаба.
              </p>
              <pre className="p-3 rounded-xl bg-[#0B0E14] border border-white/[0.08] text-[11px] font-mono text-[#C8D0DD] whitespace-pre-wrap leading-relaxed">
                {SDK_PROMPT_SNIPPET}
              </pre>
              <button
                type="button"
                onClick={handleCopySdk}
                className="w-full min-h-[46px] rounded-xl nexus-btn-primary text-[13px] font-semibold flex items-center justify-center gap-2"
              >
                {copiedSdk ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedSdk ? 'Контракт скопирован' : 'Скопировать контракт для чата игры'}</span>
              </button>

              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <div className="text-[12px] font-semibold text-[#F3F6FA]">
                  Заголовок для iframe (public/_headers)
                </div>
                <pre className="p-3 rounded-xl bg-[#0B0E14] border border-white/[0.08] text-[11px] font-mono text-[#00D2FF] whitespace-pre-wrap leading-relaxed break-all">
                  {GAME_HEADERS_SNIPPET}
                </pre>
                <button
                  type="button"
                  onClick={handleCopyHeaders}
                  className="w-full h-10 rounded-xl bg-[#0B0E14] border border-[#00D2FF]/35 text-[12px] font-semibold text-[#00D2FF] flex items-center justify-center gap-1.5"
                >
                  {copiedHeaders ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedHeaders ? 'Скопировано' : 'Скопировать _headers для игры'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
