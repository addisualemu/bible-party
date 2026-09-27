import { readFileSync, writeFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  runTransaction,
  serverTimestamp,
  onValue,
} from 'firebase/database';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const raw = env.match(/NEXT_PUBLIC_FIREBASE_CONFIG=(.+)/)?.[1];
if (!raw) throw new Error('Missing Firebase config');
const config = JSON.parse(raw);

function offset(db) {
  return new Promise((resolve, reject) => {
    onValue(
      ref(db, '.info/serverTimeOffset'),
      (snapshot) => resolve(Number(snapshot.val() ?? 0)),
      reject,
      { onlyOnce: true },
    );
  });
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const hostApp = initializeApp(config, 'host-script');
const hostAuth = getAuth(hostApp);
const hostUser = (await signInAnonymously(hostAuth)).user;
const db = getDatabase(hostApp);

const bankSnap = await get(ref(db, 'bibleParty/questionBank/questions'));
if (!bankSnap.exists()) throw new Error('Question bank is empty');
const questions = Object.values(bankSnap.val())
  .filter((q) => q && q.enabled)
  .map((q) => ({
    ...q,
    options: Array.isArray(q.options) ? q.options : Object.values(q.options ?? {}),
  }));
const deck = shuffle(questions)
  .slice(0, 5)
  .map((q) => {
    const choices = q.options.map((text, index) => ({ text, index }));
    const shuffled = shuffle(choices);
    return {
      id: q.id,
      category: q.category,
      difficulty: q.difficulty,
      question: q.question,
      options: shuffled.map((c) => c.text),
      correctIndex: shuffled.findIndex((c) => c.index === q.correctIndex),
      reference: q.reference,
      explanation: q.explanation,
    };
  });

const now = Date.now() + (await offset(db));
let code = '';
for (let attempt = 0; attempt < 5; attempt++) {
  code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  if ((await get(ref(db, `bibleParty/rooms/${code}/meta`))).exists()) continue;
  await set(ref(db, `bibleParty/rooms/${code}/meta`), {
    hostUid: hostUser.uid,
    createdAt: serverTimestamp(),
    expiresAt: now + 12 * 60 * 60 * 1000,
    settings: {
      category: 'All Scripture',
      difficulty: 'mixed',
      rounds: deck.length,
      seconds: 0,
    },
  });
  await update(ref(db, `bibleParty/rooms/${code}`), {
    private: { deck },
    state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 0 },
  });
  break;
}

const playerApp = initializeApp(config, 'player-script');
const cred = await signInAnonymously(getAuth(playerApp));
await set(ref(getDatabase(playerApp), `bibleParty/rooms/${code}/players/${cred.user.uid}`), {
  name: 'Guest',
  avatar: 1,
  joinedAt: serverTimestamp(),
});

const question = deck[0];
const result = await runTransaction(
  ref(db, `bibleParty/rooms/${code}/state`),
  (current) => {
    current ??= { phase: 'lobby', index: -1 };
    if (current.phase !== 'lobby' || current.index !== -1) return;
    return {
      phase: 'question',
      index: 0,
      durationMs: 0,
      startedAt: serverTimestamp(),
      question: {
        id: question.id,
        category: question.category,
        difficulty: question.difficulty,
        question: question.question,
        options: question.options,
      },
    };
  },
  { applyLocally: false },
);
if (!result.committed) throw new Error('Could not start the question');

const session = cred.user.toJSON();
session.appName = 'bible-party';
writeFileSync(
  new URL('./tmp-player-session.json', import.meta.url),
  JSON.stringify({
    key: `firebase:authUser:${config.apiKey}:bible-party`,
    session,
    code,
  }),
);
console.log(code);
process.exit(0);
