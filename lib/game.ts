import {
  get,
  ref,
  set,
  update,
  remove,
  serverTimestamp,
  onValue,
  onDisconnect,
  runTransaction,
} from 'firebase/database';
import { identity, services } from './firebase';
import { scoreRound, selectDeck } from './scoring';
import { readServerTimeOffset } from './server-time';
import { loadQuestionBank } from './question-bank';
import {
  AVATARS,
  type Answer,
  type GameState,
  type Meta,
  type Player,
  type Question,
  type RoomView,
  type RoundResult,
  type Settings,
} from './types';

export const ROOM_ROOT = 'bibleParty/rooms';
const roomRef = (code: string, child = '') =>
  ref(services().db, `${ROOM_ROOT}/${code}${child ? '/' + child : ''}`);
const requireCode = (code: string) => {
  if (!/^\d{6}$/.test(code))
    throw new Error('Enter the six-digit code shown on the big screen.');
};
export async function createRoom(settings: Settings) {
  const uid = await identity();
  const deck = selectDeck(await loadQuestionBank(), settings);
  if (!deck.length)
    throw new Error(
      'There are no questions in that selection. Choose another topic.',
    );
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = String(
      100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
    );
    if ((await get(roomRef(code, 'meta'))).exists()) continue;
    const now = Date.now() + (await readServerTimeOffset(services().db));
    try {
      await set(roomRef(code, 'meta'), {
        hostUid: uid,
        createdAt: serverTimestamp(),
        expiresAt: now + 12 * 60 * 60 * 1000,
        settings: { ...settings, rounds: deck.length },
      });
    } catch (error) {
      if ((await get(roomRef(code, 'meta'))).exists()) continue;
      throw error;
    }
    await update(roomRef(code), {
      private: { deck },
      state: {
        phase: 'lobby',
        index: -1,
        startedAt: 0,
        durationMs: settings.seconds * 1000,
      },
    });
    return { code, uid };
  }
  throw new Error('Couldn’t find a free game code. Please try again.');
}
export async function joinRoom(code: string, name: string, avatar: number) {
  requireCode(code);
  name = name.trim();
  if (name.length < 2 || name.length > 18)
    throw new Error('Choose a name with 2–18 characters.');
  if (!Number.isInteger(avatar) || avatar < 0 || avatar >= AVATARS.length)
    throw new Error('Choose an avatar.');
  const uid = await identity();
  const meta = (await get(roomRef(code, 'meta'))).val() as Meta | null;
  if (!meta)
    throw new Error(
      'That room wasn’t found. Double-check the code on the big screen.',
    );
  if (meta.hostUid === uid)
    throw new Error(
      'The host screen can’t join as a player. Use your phone or another browser.',
    );
  const playerRef = roomRef(code, `players/${uid}`);
  if (!(await get(playerRef)).exists())
    await set(playerRef, { name, avatar, joinedAt: serverTimestamp() });
  return { code, uid };
}
export async function readMeta(code: string) {
  requireCode(code);
  await identity();
  return (await get(roomRef(code, 'meta'))).val() as Meta | null;
}

export function watchRoom(
  code: string,
  uid: string,
  host: boolean,
  changed: (patch: Partial<RoomView>) => void,
  failed: (e: Error) => void,
) {
  const stops = ['meta', 'state', 'players', 'results'].map((key) =>
    onValue(
      roomRef(code, key),
      (snap) =>
        changed({
          [key]: snap.val() ?? (key === 'state' || key === 'meta' ? null : {}),
        }),
      failed,
    ),
  );
  stops.push(
    onValue(
      roomRef(code, 'presence'),
      (snap) => {
        const presence: RoomView['presence'] = {};
        const connections = (snap.val() ?? {}) as Record<
          string,
          Record<string, { online: boolean; lastSeen: number }>
        >;
        for (const [id, sessions] of Object.entries(connections))
          presence[id] = {
            online: Object.values(sessions).some((s) => s.online),
            lastSeen: Math.max(
              0,
              ...Object.values(sessions).map((s) => s.lastSeen),
            ),
          };
        changed({ presence });
      },
      failed,
    ),
  );
  if (!host) {
    // Listen only to this player's answers; answer lists are private to the host.
    let stopAnswer = () => {};
    const stopState = onValue(
      roomRef(code, 'state'),
      (snap) => {
        stopAnswer();
        const state = snap.val() as GameState | null;
        if (state && state.index >= 0)
          stopAnswer = onValue(
            roomRef(code, `answers/q${state.index}/${uid}`),
            (answer) =>
              changed({
                ownAnswers: answer.exists()
                  ? { [`q${state.index}`]: answer.val() }
                  : {},
              }),
            failed,
          );
      },
      failed,
    );
    stops.push(() => {
      stopState();
      stopAnswer();
    });
  } else {
    let stopAnswers = () => {};
    stops.push(
      onValue(
        roomRef(code, 'state'),
        (snap) => {
          stopAnswers();
          changed({ answers: {}, answersIndex: undefined });
          const state = snap.val() as GameState | null;
          if (state && state.index >= 0)
            stopAnswers = onValue(
              roomRef(code, `answers/q${state.index}`),
              (answers) => changed({ answers: answers.val() ?? {}, answersIndex: state.index }),
              failed,
            );
        },
        failed,
      ),
    );
    stops.push(() => stopAnswers());
  }
  return () => stops.forEach((stop) => stop());
}
export function watchConnection(
  code: string,
  uid: string,
  changed: (connected: boolean) => void,
  offset: (ms: number) => void,
  failed: (e: Error) => void,
) {
  const db = services().db;
  let presence = roomRef(code, `presence/${uid}/${crypto.randomUUID()}`);
  let stopped = false;
  const stop = onValue(ref(db, '.info/connected'), async (snap) => {
    const connected = snap.val() === true;
    changed(connected);
    if (connected)
      try {
        const current = roomRef(code, `presence/${uid}/${crypto.randomUUID()}`);
        presence = current;
        await onDisconnect(current).remove();
        if (!stopped)
          await set(current, { online: true, lastSeen: serverTimestamp() });
      } catch (e) {
        if (!stopped) failed(e as Error);
      }
  });
  const stopOffset = onValue(ref(db, '.info/serverTimeOffset'), (snap) =>
    offset(snap.val() ?? 0),
  );
  return () => {
    stopped = true;
    stop();
    stopOffset();
    void remove(presence).catch(() => {});
  };
}
export async function startNext(code: string, narrate = false) {
  const [stateSnap, deckSnap, players] = await Promise.all([
    get(roomRef(code, 'state')),
    get(roomRef(code, 'private/deck')),
    get(roomRef(code, 'players')),
  ]);
  const old = stateSnap.val() as GameState;
  if (!players.exists())
    throw new Error('Invite at least one player before starting.');
  if (!['lobby', 'reveal'].includes(old.phase)) return;
  const deck = deckSnap.val() as Question[];
  const index = old.index + 1;
  const result = await runTransaction(
    roomRef(code, 'state'),
    (current) => {
      current ??= old; // The SDK may initially invoke a transaction with an empty local cache.
      if (current.index !== old.index || current.phase !== old.phase) return;
      if (index >= deck.length) return { ...current, phase: 'finished' };
      const { id, category, difficulty, question, options, voiceUrl } = deck[index];
      return {
        phase: narrate && voiceUrl && old.durationMs > 0 ? 'reading' : 'question',
        index,
        durationMs: old.durationMs,
        startedAt: serverTimestamp(),
        question: { id, category, difficulty, question, options, ...(voiceUrl && { voiceUrl }) },
      };
    },
    { applyLocally: false },
  );
  if (!result.committed)
    throw new Error('The round already changed. Your screen will catch up.');
}
export async function openAnswerWindow(code: string, index: number, startedAt: number) {
  const stateRef = roomRef(code, 'state');
  const snapshot = await get(stateRef);
  await runTransaction(stateRef, (cached) => {
    const state: GameState | null = cached ?? snapshot.val();
    if (state?.phase !== 'reading' || state.index !== index || state.startedAt !== startedAt) return;
    return { ...state, phase: 'question', startedAt: serverTimestamp() };
  }, { applyLocally: false });
}

export async function submitAnswer(
  code: string,
  index: number,
  choice: number,
) {
  const uid = await identity();
  if (!Number.isInteger(choice) || choice < 0 || choice > 3)
    throw new Error('Choose one of the four answers.');
  await set(roomRef(code, `answers/q${index}/${uid}`), {
    choice,
    submittedAt: serverTimestamp(),
  });
}
export async function revealRound(code: string) {
  let state = (await get(roomRef(code, 'state'))).val() as GameState;
  if (state.phase === 'question') {
    const result = await runTransaction(
      roomRef(code, 'state'),
      (current) => {
        current ??= state;
        return current.phase === 'question' && current.index === state.index
          ? { ...current, phase: 'closing' }
          : undefined;
      },
      { applyLocally: false },
    );
    if (!result.committed) return;
    state = result.snapshot.val() as GameState;
  }
  if (state.phase !== 'closing') return;
  const [question, players, answers, previous] = await Promise.all([
    get(roomRef(code, `private/deck/${state.index}`)),
    get(roomRef(code, 'players')),
    get(roomRef(code, `answers/q${state.index}`)),
    state.index > 0
      ? get(roomRef(code, `results/q${state.index - 1}`))
      : Promise.resolve(null),
  ]);
  const scored = scoreRound(
    question.val() as Question,
    (players.val() as Record<string, Player>) ?? {},
    (answers.val() as Record<string, Answer>) ?? {},
    state.startedAt,
    state.durationMs,
    previous?.val() as RoundResult | undefined,
  );
  await update(roomRef(code), {
    state: { ...state, phase: 'reveal' },
    [`results/q${state.index}`]: scored,
  });
}
export async function closeRoom(code: string) {
  await update(roomRef(code, 'state'), { phase: 'closed' });
}
export async function rematchRoom(code: string, settings: Settings) {
  requireCode(code);
  const uid = await identity();
  const [metaSnap, stateSnap] = await Promise.all([
    get(roomRef(code, 'meta')),
    get(roomRef(code, 'state')),
  ]);
  const meta = metaSnap.val() as Meta | null;
  if (!meta)
    throw new Error(
      'This room wasn’t found. Return home and check the game code.',
    );
  if (meta.hostUid !== uid)
    throw new Error(
      'This room belongs to another host. Open it in the browser that created it.',
    );
  const state = stateSnap.val() as GameState | null;
  if (state?.phase !== 'finished')
    throw new Error(
      'Finish this game before starting another one in the same room.',
    );
  const deck = selectDeck(await loadQuestionBank(), settings);
  if (!deck.length)
    throw new Error(
      'There are no questions in that selection. Choose another topic.',
    );
  const now = Date.now() + (await readServerTimeOffset(services().db));
  await update(roomRef(code), {
    meta: {
      hostUid: meta.hostUid,
      createdAt: meta.createdAt,
      expiresAt: now + 12 * 60 * 60 * 1000,
      settings: { ...settings, rounds: deck.length },
    },
    private: { deck },
    state: {
      phase: 'lobby',
      index: -1,
      startedAt: 0,
      durationMs: settings.seconds * 1000,
    },
    answers: null,
    results: null,
  });
}
