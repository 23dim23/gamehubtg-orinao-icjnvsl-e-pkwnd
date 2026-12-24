import { LeaderboardScope } from '../types';

export interface SeedLeaderboardPlayer {
  user_id: number;
  name: string;
  username: string;
  frame_class: string;
  scores: Record<LeaderboardScope, number>;
}

export const SEED_LEADERBOARD_PLAYERS: SeedLeaderboardPlayer[] = [
  {
    user_id: 20411,
    name: 'Артем Волков',
    username: 'artem_v',
    frame_class: 'hub-frame-apex',
    scores: { global: 12480, neighbor: 14850, g2048: 18432 },
  },
  {
    user_id: 20892,
    name: 'Марина Ли',
    username: 'marina_lee',
    frame_class: 'hub-frame-gold',
    scores: { global: 11210, neighbor: 13200, g2048: 16384 },
  },
  {
    user_id: 21104,
    name: 'Дмитрий К.',
    username: 'dmitry_k',
    frame_class: 'hub-frame-cobalt',
    scores: { global: 9850, neighbor: 11940, g2048: 12288 },
  },
  {
    user_id: 22318,
    name: 'София Орлова',
    username: 'sofia_orlova',
    frame_class: 'hub-frame-cyan',
    scores: { global: 8420, neighbor: 9860, g2048: 10240 },
  },
  {
    user_id: 23007,
    name: 'Макс Громов',
    username: 'max_grom',
    frame_class: 'hub-frame-cyan',
    scores: { global: 7190, neighbor: 8420, g2048: 8192 },
  },
  {
    user_id: 24119,
    name: 'Елена Сокол',
    username: 'elena_sokol',
    frame_class: 'hub-frame-default',
    scores: { global: 5830, neighbor: 6950, g2048: 7168 },
  },
  {
    user_id: 25440,
    name: 'Игорь Т.',
    username: 'igor_play',
    frame_class: 'hub-frame-default',
    scores: { global: 4610, neighbor: 5340, g2048: 5120 },
  },
  {
    user_id: 26781,
    name: 'Ника Мороз',
    username: 'nika_m',
    frame_class: 'hub-frame-cobalt',
    scores: { global: 3290, neighbor: 4120, g2048: 4096 },
  },
  {
    user_id: 27902,
    name: 'Кирилл Д.',
    username: 'kirill_d',
    frame_class: 'hub-frame-default',
    scores: { global: 2140, neighbor: 2890, g2048: 3072 },
  },
  {
    user_id: 28515,
    name: 'Анна В.',
    username: 'anna_win',
    frame_class: 'hub-frame-default',
    scores: { global: 1120, neighbor: 1640, g2048: 2048 },
  },
];
