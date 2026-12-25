import { GameRecord } from '../types';

const LOCAL_GAME_ARTWORK: { match: (g: GameRecord) => boolean; src: string }[] = [
  {
    match: (g) =>
      g.game_id === 'ext_my21ay6a_miac7ffs' ||
      /2048/i.test(g.title) ||
      /2048resonance/i.test(g.entry_url),
    src: '/assets/games/2048.jpg',
  },
  {
    match: (g) =>
      g.game_id === 'ext_my21dcsh_8z521mc1' ||
      /ball\s*jump/i.test(g.title) ||
      /balljump/i.test(g.entry_url),
    src: '/assets/games/ball_jump.jpg',
  },
  {
    match: (g) =>
      g.game_id === 'ext_my2pxrga_iypwbmt3' ||
      /бизнес\s*импери|монополи|business\s*empire/i.test(g.title) ||
      /businessempire/i.test(g.entry_url),
    src: '/assets/games/business_empire.jpg',
  },
  {
    match: (g) =>
      g.game_id === 'ext_my2sqieb_c21x4yxv' ||
      /дурак|durak/i.test(g.title) ||
      /durakonline/i.test(g.entry_url),
    src: '/assets/games/durak_online.jpg',
  },
];

export function resolveGameArtwork(game: GameRecord, variant: 'card' | 'hero' = 'card'): string | undefined {
  if (variant === 'hero' && game.hero_image?.trim()) {
    return game.hero_image.trim();
  }
  if (game.cover_image?.trim()) {
    return game.cover_image.trim();
  }
  const matched = LOCAL_GAME_ARTWORK.find((item) => item.match(game));
  return matched?.src;
}
