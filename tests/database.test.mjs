import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  ref,
  get,
  set,
  update,
  remove,
  serverTimestamp,
  runTransaction,
} from 'firebase/database';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-bible-party',
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: await readFile(
        new URL('../database.rules.json', import.meta.url),
        'utf8',
      ),
    },
  });
  await env.clearDatabase();
});
after(async () => {
  await env?.cleanup();
});
const question = {
  id: 'test-1',
  category: 'Old Testament',
  difficulty: 'easy',
  question: 'Who built the ark?',
  options: ['Noah', 'Moses', 'David', 'Paul'],
};
const privateQuestion = {
  ...question,
  correctIndex: 0,
  reference: 'Genesis 6:14',
  explanation: 'God instructed Noah to build an ark.',
};
const path = 'bibleParty/rooms/654321';
const db = (uid) =>
  uid
    ? env.authenticatedContext(uid).database()
    : env.unauthenticatedContext().database();
test('complete two-player game, immutable answers and host-only controls', async () => {
  const host = db('host'),
    a = db('anna'),
    b = db('ben'),
    outsider = db('outsider'),
    anon = db();
  await assertFails(get(ref(anon, `${path}/meta`)));
  await assertFails(get(ref(a, 'bibleParty/rooms')));
  await assertSucceeds(
    set(ref(host, `${path}/meta`), {
      hostUid: 'host',
      createdAt: serverTimestamp(),
      expiresAt: Date.now() + 3600000,
      settings: {
        category: 'All Scripture',
        difficulty: 'mixed',
        rounds: 2,
        seconds: 20,
      },
    }),
  );
  await assertFails(update(ref(a, `${path}/meta`), { hostUid: 'anna' }));
  await assertFails(update(ref(host, `${path}/meta`), { hostUid: 'anna' }));
  await assertSucceeds(
    update(ref(host, path), {
      private: { deck: [privateQuestion, privateQuestion] },
      state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 20000 },
    }),
  );
  await assertFails(get(ref(outsider, `${path}/state`)));
  await assertFails(
    set(ref(a, `${path}/players/ben`), {
      name: 'Imposter',
      avatar: 0,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(a, `${path}/players/anna`), {
      name: 'Anna',
      avatar: 0,
      joinedAt: serverTimestamp(),
      score: 99999,
    }),
  );
  await Promise.all([
    assertSucceeds(
      set(ref(a, `${path}/players/anna`), {
        name: 'Anna',
        avatar: 0,
        joinedAt: serverTimestamp(),
      }),
    ),
    assertSucceeds(
      set(ref(b, `${path}/players/ben`), {
        name: 'Ben',
        avatar: 1,
        joinedAt: serverTimestamp(),
      }),
    ),
  ]);
  await assertSucceeds(get(ref(a, `${path}/players`)));
  await assertFails(get(ref(a, `${path}/private`)));
  await assertFails(update(ref(a, `${path}/state`), { phase: 'question' }));
  await assertFails(
    set(ref(a, `${path}/answers/q0/anna`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(ref(host, `${path}/state`), {
      phase: 'question',
      index: 0,
      startedAt: serverTimestamp(),
      durationMs: 20000,
      question,
    }),
  );
  await assertFails(
    set(ref(outsider, `${path}/players/outsider`), {
      name: 'Latecomer',
      avatar: 0,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(a, `${path}/answers/q0/anna`), {
      choice: 1.5,
      submittedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(a, `${path}/answers/q0/anna`), { choice: 0, submittedAt: 1 }),
  );
  await assertFails(
    set(ref(a, `${path}/answers/q1/anna`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(a, `${path}/answers/q0/ben`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
  await Promise.all([
    assertSucceeds(
      set(ref(a, `${path}/answers/q0/anna`), {
        choice: 0,
        submittedAt: serverTimestamp(),
      }),
    ),
    assertSucceeds(
      set(ref(b, `${path}/answers/q0/ben`), {
        choice: 1,
        submittedAt: serverTimestamp(),
      }),
    ),
  ]);
  await assertSucceeds(get(ref(a, `${path}/answers/q0/anna`)));
  await assertFails(get(ref(a, `${path}/answers/q0/ben`)));
  await assertFails(get(ref(a, `${path}/answers/q0`)));
  assert.equal(
    Object.keys((await get(ref(host, `${path}/answers/q0`))).val()).length,
    2,
  );
  await assertFails(
    set(ref(a, `${path}/answers/q0/anna`), {
      choice: 2,
      submittedAt: serverTimestamp(),
    }),
  );
  await assertFails(remove(ref(a, `${path}/answers/q0/anna`)));
  await assertFails(remove(ref(host, `${path}/answers/q0/anna`)));
  await assertSucceeds(
    update(ref(host, `${path}/state`), { phase: 'closing' }),
  );
  const points = {
    anna: {
      points: 900,
      correct: true,
      streak: 1,
      speedBonus: 400,
      streakBonus: 0,
    },
    ben: {
      points: 0,
      correct: false,
      streak: 0,
      speedBonus: 0,
      streakBonus: 0,
    },
  };
  const result = {
    correctIndex: 0,
    reference: 'Genesis 6:14',
    explanation: 'God instructed Noah to build an ark.',
    points,
  };
  const current = (await get(ref(host, `${path}/state`))).val();
  await assertFails(set(ref(a, `${path}/results/q0`), result));
  await assertFails(
    set(ref(host, `${path}/results/q0`), { ...result, injected: 'extra' }),
  );
  await assertSucceeds(
    update(ref(host, path), {
      state: { ...current, phase: 'reveal' },
      'results/q0': result,
    }),
  );
  await assertSucceeds(get(ref(a, `${path}/results`)));
  await assertFails(set(ref(host, `${path}/results/q0`), result));
  await assertFails(update(ref(host, `${path}/state`), { phase: 'finished' }));
  const prior = (await get(ref(host, `${path}/state`))).val();
  const next = await runTransaction(
    ref(host, `${path}/state`),
    (s) => {
      s ??= prior;
      return s.phase === 'reveal'
        ? { ...s, phase: 'question', index: 1, startedAt: serverTimestamp() }
        : undefined;
    },
    { applyLocally: false },
  );
  assert.equal(next.committed, true);
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database(), `${path}/state`), {
      startedAt: Date.now() - 21000,
    });
  });
  await assertFails(
    set(ref(a, `${path}/answers/q1/anna`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    update(ref(host, `${path}/state`), { phase: 'closing' }),
  );
  const last = (await get(ref(host, `${path}/state`))).val();
  await assertSucceeds(
    update(ref(host, path), {
      state: { ...last, phase: 'reveal' },
      'results/q1': result,
    }),
  );
  await assertSucceeds(
    update(ref(host, `${path}/state`), { phase: 'finished' }),
  );
  await assertSucceeds(update(ref(host, `${path}/state`), { phase: 'closed' }));
});
test('per-connection presence survives old disconnects and forbids impersonation', async () => {
  const host = db('host'),
    a = db('anna');
  const first = `${path}/presence/host/old`,
    second = `${path}/presence/host/new`;
  await assertSucceeds(
    set(ref(host, first), { online: true, lastSeen: serverTimestamp() }),
  );
  await assertSucceeds(
    set(ref(host, second), { online: true, lastSeen: serverTimestamp() }),
  );
  await assertSucceeds(remove(ref(host, first)));
  assert.equal(
    (await get(ref(a, `${path}/presence/host`))).val().new.online,
    true,
  );
  await assertFails(
    set(ref(a, second), { online: false, lastSeen: serverTimestamp() }),
  );
});
test('expired rooms reject reads and writes; private decks reject unbounded data', async () => {
  const host = db('host');
  const p = 'bibleParty/rooms/654322';
  await set(ref(host, `${p}/meta`), {
    hostUid: 'host',
    createdAt: serverTimestamp(),
    expiresAt: Date.now() + 3600000,
    settings: {
      category: 'All Scripture',
      difficulty: 'mixed',
      rounds: 1,
      seconds: 20,
    },
  });
  await assertFails(
    set(ref(host, `${p}/private`), {
      deck: [{ ...privateQuestion, extra: 'forbidden' }],
    }),
  );
  await assertFails(
    set(ref(host, `${p}/private`), {
      deck: { 0: privateQuestion, 36: privateQuestion },
    }),
  );
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database(), `${path}/meta`), { expiresAt: 1 });
  });
  await assertFails(get(ref(host, `${path}/state`)));
  await assertFails(update(ref(host, `${path}/state`), { phase: 'closed' }));
});
