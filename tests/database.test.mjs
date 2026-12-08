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
const catalogPath = 'bibleParty/questionBank';
const manager = (uid = 'editor', overrides = {}) =>
  env
    .authenticatedContext(uid, {
      email: 'manager@example.com',
      firebase: { sign_in_provider: 'password' },
      ...overrides,
    })
    .database();
const catalogQuestion = { ...privateQuestion, enabled: true };
const catalogUpdate = (questions, revision = 2) => ({
  revision,
  updatedAt: serverTimestamp(),
  updatedBy: 'editor',
  questions,
});
async function seedCatalog() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await set(ref(ctx.database(), 'bibleParty/managerAccess'), {
      ownerEmail: 'manager@example.com',
    });
    await set(ref(ctx.database(), 'bibleParty/categories'), {
      'Old Testament': { createdAt: 1 },
      'New Testament': { createdAt: 1 },
      'Life of Jesus': { createdAt: 1 },
      Miracles: { createdAt: 1 },
      Parables: { createdAt: 1 },
      Prophets: { createdAt: 1 },
      'Women of the Bible': { createdAt: 1 },
    });
    await set(ref(ctx.database(), catalogPath), {
      revision: 1,
      updatedAt: 1,
      updatedBy: 'seed',
      questions: { 'test-1': catalogQuestion },
    });
  });
}
test('managers can register new collections used by catalog and room settings', async () => {
  await seedCatalog();
  await assertFails(
    set(ref(db('player'), 'bibleParty/categories/Kings'), {
      createdAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(manager(), catalogPath), {
      ...catalogUpdate({
        kings: { ...catalogQuestion, id: 'kings', category: 'Kings' },
      }),
    }),
  );
  await assertSucceeds(
    set(ref(manager(), 'bibleParty/categories/Kings'), {
      createdAt: serverTimestamp(),
    }),
  );
  await assertFails(
    set(ref(manager(), 'bibleParty/categories/Kings'), {
      createdAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(
      ref(manager(), catalogPath),
      catalogUpdate({
        'test-1': catalogQuestion,
        kings: { ...catalogQuestion, id: 'kings', category: 'Kings' },
      }),
    ),
  );
  await assertSucceeds(
    set(ref(db('host'), 'bibleParty/rooms/777777/meta'), {
      hostUid: 'host',
      createdAt: serverTimestamp(),
      expiresAt: Date.now() + 60_000,
      settings: {
        category: 'Kings',
        difficulty: 'mixed',
        rounds: 1,
        seconds: 20,
      },
    }),
  );
  assert.equal(
    (await get(ref(manager(), 'bibleParty/categories/Kings'))).exists(),
    true,
  );
});
test('catalog access requires the manager password account and cannot be self-granted', async () => {
  await seedCatalog();
  const valid = catalogUpdate({ 'test-1': catalogQuestion });
  await assertFails(get(ref(db(), catalogPath)));
  await assertSucceeds(get(ref(db('player'), catalogPath)));
  await assertSucceeds(get(ref(manager(), 'bibleParty/managerAccess')));
  for (const actor of [
    db('player'),
    manager('other', { email: 'other@example.com' }),
    manager('google', {
      email_verified: true,
      firebase: { sign_in_provider: 'google.com' },
    }),
  ]) {
    await assertFails(get(ref(actor, 'bibleParty/managerAccess')));
    await assertFails(set(ref(actor, catalogPath), valid));
    await assertFails(
      set(
        ref(actor, 'bibleParty/managerAccess/ownerEmail'),
        'other@example.com',
      ),
    );
  }
  await assertFails(
    set(
      ref(manager(), 'bibleParty/managerAccess/ownerEmail'),
      'other@example.com',
    ),
  );
  await assertSucceeds(set(ref(manager(), catalogPath), valid));
});
test('catalog rules enforce metadata, schema and whole-bank revisions, including narrow writes', async () => {
  await seedCatalog();
  const target = ref(manager(), catalogPath);
  for (const patch of [
    { question: 'x'.repeat(301) },
    { correctIndex: 4 },
    { extra: true },
    { id: 'mismatch' },
    { options: ['A', 'B', 'C', 'D', 'E'] },
    { options: ['A', 'A', 'C', 'D'] },
    { enabled: 'yes' },
  ]) {
    await assertFails(
      set(
        target,
        catalogUpdate({ 'test-1': { ...catalogQuestion, ...patch } }),
      ),
    );
  }
  await assertFails(set(target, catalogUpdate('invalid')));
  await assertFails(
    set(target, {
      ...catalogUpdate({ 'test-1': catalogQuestion }),
      updatedBy: 'imposter',
    }),
  );
  await assertFails(
    set(target, catalogUpdate({ 'test-1': catalogQuestion }, 1)),
  );
  await assertFails(
    set(
      ref(manager(), `${catalogPath}/questions/test-1/question`),
      'Bypass revision?',
    ),
  );
  await assertFails(remove(ref(manager(), `${catalogPath}/questions/test-1`)));
  await assertFails(remove(target));
  await assertSucceeds(
    set(
      target,
      catalogUpdate({ 'test-1': { ...catalogQuestion, enabled: false } }),
    ),
  );
  await assertFails(
    set(target, catalogUpdate({ 'test-1': catalogQuestion }, 2)),
  );
  await assertSucceeds(set(target, catalogUpdate({}, 3)));
  const empty = (await get(target)).val();
  assert.equal(empty.revision, 3);
  assert.equal(empty.questions, undefined);
});
test('invalid catalog batch is all-or-nothing, and edits do not alter an existing room deck', async () => {
  await seedCatalog();
  const target = ref(manager(), catalogPath);
  await env.withSecurityRulesDisabled((ctx) =>
    set(ref(ctx.database(), 'bibleParty/rooms/888888/private/deck'), [
      privateQuestion,
    ]),
  );
  await assertFails(
    set(
      target,
      catalogUpdate({
        'test-1': catalogQuestion,
        valid: { ...catalogQuestion, id: 'valid' },
        bad: { ...catalogQuestion, id: 'bad', correctIndex: 8 },
      }),
    ),
  );
  assert.equal((await get(target)).val().revision, 1);
  assert.equal(
    (await get(ref(manager(), `${catalogPath}/questions/valid`))).exists(),
    false,
  );
  await assertSucceeds(
    set(
      target,
      catalogUpdate({
        'test-1': { ...catalogQuestion, question: 'Revised question?' },
      }),
    ),
  );
  await env.withSecurityRulesDisabled(async (ctx) =>
    assert.deepEqual(
      (
        await get(ref(ctx.database(), 'bibleParty/rooms/888888/private/deck'))
      ).val(),
      [privateQuestion],
    ),
  );
});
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
        revealLeaderboard: true,
        revealContestants: false,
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
  await assertFails(set(ref(host, `${path}/meta/settings/revealContestants`), 'yes'));
  await assertSucceeds(set(ref(host, `${path}/meta/settings/revealContestants`), true));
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
      phase: 'reading',
      index: 0,
      startedAt: serverTimestamp(),
      durationMs: 20000,
      question: { ...question, voiceUrl: 'https://firebasestorage.googleapis.com/v0/b/test' },
    }),
  );
  await assertFails(set(ref(a, `${path}/answers/q0/anna`), {
    choice: 0,
    submittedAt: serverTimestamp(),
  }));
  await assertFails(update(ref(a, `${path}/state`), {
    phase: 'question', startedAt: serverTimestamp(),
  }));
  await assertSucceeds(update(ref(host, `${path}/state`), {
    phase: 'question', startedAt: serverTimestamp(),
  }));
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
test('untimed rooms accept answers long after the question opened', async () => {
  const host = db('host'),
    a = db('anna');
  const p = 'bibleParty/rooms/111111';
  await assertFails(
    set(ref(host, `${p}/meta`), {
      hostUid: 'host',
      createdAt: serverTimestamp(),
      expiresAt: Date.now() + 3600000,
      settings: {
        category: 'All Scripture',
        difficulty: 'mixed',
        rounds: 1,
        seconds: 15,
      },
    }),
  );
  await assertSucceeds(
    set(ref(host, `${p}/meta`), {
      hostUid: 'host',
      createdAt: serverTimestamp(),
      expiresAt: Date.now() + 3600000,
      settings: {
        category: 'All Scripture',
        difficulty: 'mixed',
        rounds: 1,
        seconds: 0,
      },
    }),
  );
  await assertFails(
    update(ref(host, p), {
      private: { deck: [privateQuestion] },
      state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 20000 },
    }),
  );
  await assertSucceeds(
    update(ref(host, p), {
      private: { deck: [privateQuestion] },
      state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 0 },
    }),
  );
  await assertSucceeds(
    set(ref(a, `${p}/players/anna`), {
      name: 'Anna',
      avatar: 0,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(ref(host, `${p}/state`), {
      phase: 'question',
      index: 0,
      startedAt: serverTimestamp(),
      durationMs: 0,
      question,
    }),
  );
  await env.withSecurityRulesDisabled(async (context) => {
    await update(ref(context.database(), `${p}/state`), {
      startedAt: Date.now() - 120000,
    });
  });
  await assertSucceeds(
    set(ref(a, `${p}/answers/q0/anna`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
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
test('host can rematch a finished room and players answer the new game', async () => {
  const host = db('host'),
    a = db('anna'),
    cara = db('cara');
  const p = 'bibleParty/rooms/333333';
  const settings = {
    category: 'All Scripture',
    difficulty: 'mixed',
    rounds: 1,
    seconds: 20,
  };
  await assertSucceeds(
    set(ref(host, `${p}/meta`), {
      hostUid: 'host',
      createdAt: serverTimestamp(),
      expiresAt: Date.now() + 3600000,
      settings,
    }),
  );
  const createdAt = (await get(ref(host, `${p}/meta/createdAt`))).val();
  await assertSucceeds(
    update(ref(host, p), {
      private: { deck: [privateQuestion] },
      state: { phase: 'lobby', index: -1, startedAt: 0, durationMs: 20000 },
    }),
  );
  await assertSucceeds(
    set(ref(a, `${p}/players/anna`), {
      name: 'Anna',
      avatar: 0,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(ref(host, `${p}/state`), {
      phase: 'question',
      index: 0,
      startedAt: serverTimestamp(),
      durationMs: 20000,
      question,
    }),
  );
  await assertSucceeds(
    set(ref(a, `${p}/answers/q0/anna`), {
      choice: 0,
      submittedAt: serverTimestamp(),
    }),
  );
  const rematch = (
    seconds,
    { created = createdAt, dropResults = true } = {},
  ) => {
    const payload = {
      meta: {
        hostUid: 'host',
        createdAt: created,
        expiresAt: Date.now() + 3600000,
        settings: { ...settings, seconds },
      },
      private: { deck: [privateQuestion] },
      state: {
        phase: 'lobby',
        index: -1,
        startedAt: 0,
        durationMs: seconds * 1000,
      },
      answers: null,
    };
    if (dropResults) payload.results = null;
    return payload;
  };
  await assertFails(update(ref(host, p), rematch(20)));
  await assertFails(
    set(ref(host, `${p}/private`), { deck: [privateQuestion] }),
  );
  await assertFails(
    update(ref(host, `${p}/meta`), {
      settings: { ...settings, seconds: 10 },
    }),
  );
  await assertSucceeds(update(ref(host, `${p}/state`), { phase: 'closing' }));
  const current = (await get(ref(host, `${p}/state`))).val();
  const result = {
    correctIndex: 0,
    reference: 'Genesis 6:14',
    explanation: 'God instructed Noah to build an ark.',
    points: {
      anna: {
        points: 900,
        correct: true,
        streak: 1,
        speedBonus: 400,
        streakBonus: 0,
      },
    },
  };
  await assertSucceeds(
    update(ref(host, p), {
      state: { ...current, phase: 'reveal' },
      'results/q0': result,
    }),
  );
  await assertFails(update(ref(host, p), rematch(20)));
  await assertSucceeds(update(ref(host, `${p}/state`), { phase: 'finished' }));
  await assertFails(update(ref(a, p), rematch(20)));
  await assertFails(
    update(ref(host, p), rematch(20, { created: createdAt + 1 })),
  );
  await assertFails(update(ref(host, p), rematch(20, { dropResults: false })));
  await assertSucceeds(update(ref(host, p), rematch(10)));
  const [metaSnap, stateSnap, playersSnap, answersSnap, resultsSnap] =
    await Promise.all([
      get(ref(host, `${p}/meta`)),
      get(ref(host, `${p}/state`)),
      get(ref(host, `${p}/players`)),
      get(ref(host, `${p}/answers`)),
      get(ref(host, `${p}/results`)),
    ]);
  const state = stateSnap.val();
  const meta = metaSnap.val();
  assert.equal(state.phase, 'lobby');
  assert.equal(state.index, -1);
  assert.equal(state.question, undefined);
  assert.equal(meta.createdAt, createdAt);
  assert.equal(meta.hostUid, 'host');
  assert.equal(meta.settings.seconds, 10);
  assert.equal(meta.settings.rounds, 1);
  assert.equal(playersSnap.val().anna.name, 'Anna');
  assert.equal(answersSnap.val(), null);
  assert.equal(resultsSnap.val(), null);
  await assertFails(
    set(ref(a, `${p}/players/anna`), {
      name: 'Annabel',
      avatar: 3,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(ref(cara, `${p}/players/cara`), {
      name: 'Cara',
      avatar: 2,
      joinedAt: serverTimestamp(),
    }),
  );
  await assertSucceeds(
    set(ref(host, `${p}/state`), {
      phase: 'question',
      index: 0,
      startedAt: serverTimestamp(),
      durationMs: 10000,
      question,
    }),
  );
  await assertSucceeds(
    set(ref(a, `${p}/answers/q0/anna`), {
      choice: 1,
      submittedAt: serverTimestamp(),
    }),
  );
  assert.equal((await get(ref(a, `${p}/answers/q0/anna`))).val().choice, 1);
});
