import { AVATARS } from './types';

const KEY = 'bible-party-player';

export type PlayerProfile = { name: string; avatar: number };

function emptyProfile(): PlayerProfile {
  return { name: '', avatar: 0 };
}

export function loadPlayerProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyProfile();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return emptyProfile();
    const record = parsed as { name?: unknown; avatar?: unknown };
    const name =
      typeof record.name === 'string' ? record.name.trim().slice(0, 18) : '';
    const avatar =
      typeof record.avatar === 'number' &&
      Number.isInteger(record.avatar) &&
      record.avatar >= 0 &&
      record.avatar < AVATARS.length
        ? record.avatar
        : 0;
    return { name, avatar };
  } catch {
    return emptyProfile();
  }
}

export function savePlayerProfile(profile: PlayerProfile) {
  const name = profile.name.trim().slice(0, 18);
  const avatar =
    Number.isInteger(profile.avatar) &&
    profile.avatar >= 0 &&
    profile.avatar < AVATARS.length
      ? profile.avatar
      : 0;
  try {
    localStorage.setItem(KEY, JSON.stringify({ name, avatar }));
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
}
