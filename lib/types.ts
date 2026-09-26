export type Category =
  | 'All Scripture'
  | 'Old Testament'
  | 'New Testament'
  | 'Life of Jesus'
  | 'Miracles'
  | 'Parables'
  | 'Prophets'
  | 'Women of the Bible';
export type Difficulty = 'mixed' | 'easy' | 'medium' | 'hard' | 'expert';
export type Question = {
  id: string;
  category: Exclude<Category, 'All Scripture'>;
  difficulty: Exclude<Difficulty, 'mixed'>;
  question: string;
  options: string[];
  correctIndex: number;
  reference: string;
  explanation: string;
};
export type Settings = {
  category: Category;
  difficulty: Difficulty;
  rounds: number;
  seconds: number;
};
export type Meta = {
  hostUid: string;
  createdAt: number;
  expiresAt: number;
  settings: Settings;
};
export type Player = { name: string; avatar: number; joinedAt: number };
export type Answer = { choice: number; submittedAt: number };
export type Points = {
  points: number;
  correct: boolean;
  streak: number;
  speedBonus: number;
  streakBonus: number;
};
export type RoundResult = {
  correctIndex: number;
  reference: string;
  explanation: string;
  points: Record<string, Points>;
};
export type GameState = {
  phase: 'lobby' | 'question' | 'closing' | 'reveal' | 'finished' | 'closed';
  index: number;
  startedAt: number;
  durationMs: number;
  question?: Pick<
    Question,
    'id' | 'category' | 'difficulty' | 'question' | 'options'
  >;
};
export type RoomView = {
  meta: Meta | null;
  state: GameState | null;
  players: Record<string, Player>;
  results: Record<string, RoundResult>;
  answers: Record<string, Answer>;
  ownAnswers: Record<string, Answer>;
  presence: Record<string, { online: boolean; lastSeen: number }>;
};
export const AVATARS = [
  '🦁',
  '🕊️',
  '🌻',
  '🐑',
  '🐳',
  '🌈',
  '🦋',
  '🌿',
  '⭐',
  '🍇',
  '🐪',
  '🔥',
];
export const DEFAULT_SETTINGS: Settings = {
  category: 'All Scripture',
  difficulty: 'mixed',
  rounds: 10,
  seconds: 20,
};
export const EMPTY_ROOM: RoomView = {
  meta: null,
  state: null,
  players: {},
  results: {},
  answers: {},
  ownAnswers: {},
  presence: {},
};
