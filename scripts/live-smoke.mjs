import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, signInAnonymously, deleteUser } from 'firebase/auth';
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  onValue,
  serverTimestamp,
} from 'firebase/database';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { readServerTimeOffset } from '../lib/server-time.ts';
for (const name of ['.env.local', '.env']) {
  const file = new URL(`../${name}`, import.meta.url);
  if (!existsSync(file)) continue;
  const parsed = parseEnv(readFileSync(file, 'utf8'));
  for (const [key, value] of Object.entries(parsed)) {
    process.env[key] ??= value;
  }
}
const config = JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG ?? '');
if (!config?.apiKey || !config.databaseURL || !config.projectId) {
  throw new Error(
    'Missing NEXT_PUBLIC_FIREBASE_CONFIG. Copy .env.example to .env.',
  );
}
const clients = [];
let code;
async function client(name) {
  const app = initializeApp(config, `smoke-${name}-${Date.now()}`);
  const auth = getAuth(app);
  const user = (await signInAnonymously(auth)).user;
  const db = getDatabase(app);
  const c = { app, auth, db, uid: user.uid };
  clients.push(c);
  return c;
}
const require = createRequire(import.meta.url);
async function cleanupRoom() {
  if (!code) return;
  const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth');
  const { requireAuth } = require('firebase-tools/lib/requireAuth');
  const { Client } = require('firebase-tools/lib/apiv2');
  await requireAuth({
    project: config.projectId,
    ...getGlobalDefaultAccount(),
    nonInteractive: true,
  });
  await new Client({ urlPrefix: config.databaseURL }).delete(
    `/bibleParty/rooms/${code}.json`,
  );
}
try {
  const [host, a, b] = await Promise.all([
    client('host'),
    client('a'),
    client('b'),
  ]);
  for (let i = 0; i < 10; i++) {
    const candidate = String(100000 + Math.floor(Math.random() * 900000));
    if (
      !(await get(ref(host.db, `bibleParty/rooms/${candidate}/meta`))).exists()
    ) {
      code = candidate;
      break;
    }
  }
  assert.ok(code);
  const path = `bibleParty/rooms/${code}`;
  // Exercise the exact clock lookup used by Create game room. A get() on
  // .info/serverTimeOffset rejects with "Invalid token in path" on production.
  const offset = await readServerTimeOffset(host.db);
  assert.ok(Number.isFinite(offset));
  await set(ref(host.db, `${path}/meta`), {
    hostUid: host.uid,
    createdAt: serverTimestamp(),
    expiresAt: Date.now() + offset + 3600000,
    settings: {
      category: 'All Scripture',
      difficulty: 'mixed',
      rounds: 1,
      seconds: 20,
    },
  });
  const q = {
    id: 'smoke',
    category: 'Old Testament',
    difficulty: 'easy',
    question: 'Who built the ark?',
    options: ['Noah', 'Moses', 'David', 'Paul'],
  };
  await update(ref(host.db, path), {
    private: {
      deck: [
        {
          ...q,
          correctIndex: 0,
          reference: 'Genesis 6:14',
          explanation: 'God instructed Noah to build an ark.',
        },
      ],
    },
    state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 20000 },
  });
  await Promise.all([
    set(ref(a.db, `${path}/players/${a.uid}`), {
      name: 'Test Anna',
      avatar: 0,
      joinedAt: serverTimestamp(),
    }),
    set(ref(b.db, `${path}/players/${b.uid}`), {
      name: 'Test Ben',
      avatar: 1,
      joinedAt: serverTimestamp(),
    }),
  ]);
  const received = new Promise((resolve, reject) => {
    let stop = () => {};
    const timeout = setTimeout(() => {
      stop();
      reject(new Error('Player did not receive the live question.'));
    }, 12000);
    stop = onValue(
      ref(a.db, `${path}/state`),
      (snap) => {
        if (snap.val()?.phase === 'question') {
          clearTimeout(timeout);
          stop();
          resolve(snap.val());
        }
      },
      reject,
    );
  });
  await set(ref(host.db, `${path}/state`), {
    phase: 'question',
    index: 0,
    startedAt: serverTimestamp(),
    durationMs: 20000,
    question: q,
  });
  await received;
  await Promise.all([
    set(ref(a.db, `${path}/answers/q0/${a.uid}`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
    set(ref(b.db, `${path}/answers/q0/${b.uid}`), {
      choice: 1,
      submittedAt: serverTimestamp(),
    }),
  ]);
  const answers = (await get(ref(host.db, `${path}/answers/q0`))).val();
  assert.equal(Object.keys(answers).length, 2);
  await assert.rejects(get(ref(a.db, `${path}/private`)));
  await assert.rejects(update(ref(a.db, `${path}/state`), { phase: 'closed' }));
  await update(ref(host.db, `${path}/state`), { phase: 'closing' });
  const state = (await get(ref(host.db, `${path}/state`))).val();
  const points = {
    [a.uid]: {
      points: 500,
      correct: true,
      streak: 1,
      speedBonus: 0,
      streakBonus: 0,
    },
    [b.uid]: {
      points: 0,
      correct: false,
      streak: 0,
      speedBonus: 0,
      streakBonus: 0,
    },
  };
  await update(ref(host.db, path), {
    state: { ...state, phase: 'reveal' },
    'results/q0': {
      correctIndex: 0,
      reference: 'Genesis 6:14',
      explanation: 'God instructed Noah to build an ark.',
      points,
    },
  });
  assert.equal(
    (await get(ref(b.db, `${path}/results/q0`))).val().points[a.uid].points,
    500,
  );
  await update(ref(host.db, `${path}/state`), { phase: 'finished' });
  console.log(
    'PASS: live anonymous auth, host, two players, realtime question delivery, concurrent answers, access controls, reveal and finish.',
  );
} finally {
  try {
    await cleanupRoom();
    console.log('Temporary live test room removed.');
  } finally {
    for (const c of clients) {
      if (c.auth.currentUser) await deleteUser(c.auth.currentUser);
      await deleteApp(c.app);
    }
  }
}
