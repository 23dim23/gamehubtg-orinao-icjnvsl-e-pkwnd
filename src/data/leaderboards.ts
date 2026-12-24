import { LeaderboardScope } from '../types';

export interface SeedLeaderboardPlayer {
  user_id: number;
  name: string;
  username: string;
  frame_class: string;
  scores: Record<LeaderboardScope, number>;
}

export const SEED_LEADERBOARD_PLAYERS: SeedLeaderboardPlayer[] = [];
