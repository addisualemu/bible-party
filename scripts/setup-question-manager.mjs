// Uses the existing Firebase CLI login. No service-account key is required.
// node scripts/setup-question-manager.mjs [--email approved@example.com]
// --emulator seeds local development only, including a dummy manager account.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const emulator = process.argv.includes('--emulator');
const emailAt = process.argv.indexOf('--email');
const email =
  emailAt >= 0
    ? process.argv[emailAt + 1]?.trim().toLowerCase()
    : emulator
      ? 'manager@example.com'
      : null;
if (emailAt >= 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email ?? ''))
  throw new Error('Supply a valid approved Google email.');
const project = 'notification-4194f';
const { Client } = require('firebase-tools/lib/apiv2');
if (!emulator) {
  const account = require('firebase-tools/lib/auth').getGlobalDefaultAccount();
  if (!account) throw new Error('Run firebase login first.');
  await require('firebase-tools/lib/requireAuth').requireAuth({
    project,
    ...account,
    nonInteractive: true,
  });
}
const client = new Client({
  urlPrefix: emulator
    ? 'http://127.0.0.1:9000'
    : 'https://notification-4194f.firebaseio.com',
  auth: !emulator,
});
const queryParams = emulator ? { ns: project } : {};
const headers = emulator ? { Authorization: 'Bearer owner' } : {};
async function get(path) {
  return (await client.get(path + '.json', { queryParams, headers })).body;
}
async function put(path, body) {
  await client.request({
    method: 'PUT',
    path: path + '.json',
    queryParams,
    headers,
    body: JSON.stringify(body),
  });
}
if (emulator)
  await put(
    '/.settings/rules',
    JSON.parse(
      await readFile(
        new URL('../database.rules.json', import.meta.url),
        'utf8',
      ),
    ),
  );
const catalogPath = '/bibleParty/questionBank';
const categoriesPath = '/bibleParty/categories';
const defaultCategories = [
  'Old Testament',
  'New Testament',
  'Life of Jesus',
  'Miracles',
  'Parables',
  'Prophets',
  'Women of the Bible',
];
const existing = await get(catalogPath);
if (!existing) {
  const source = await readFile(
    new URL('../lib/questions.ts', import.meta.url),
    'utf8',
  );
  const { QUESTIONS } = await import(
    'data:text/javascript;base64,' +
      Buffer.from(
        ts.transpileModule(source, {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
      ).toString('base64')
  );
  await put(catalogPath, {
    revision: 1,
    updatedAt: Date.now(),
    updatedBy: 'initial-setup',
    questions: Object.fromEntries(
      QUESTIONS.map((q) => [q.id, { ...q, enabled: true }]),
    ),
  });
  console.log(
    `Initialized ${QUESTIONS.length} questions${emulator ? ' in the emulator' : ''}.`,
  );
} else console.log(`Kept existing catalog, revision ${existing.revision}.`);
const existingCategories = (await get(categoriesPath)) ?? {};
const categorySeed = Object.fromEntries(
  defaultCategories
    .filter((name) => !existingCategories[name])
    .map((name) => [name, { createdAt: Date.now() }]),
);
if (Object.keys(categorySeed).length) {
  await put(categoriesPath, { ...existingCategories, ...categorySeed });
  console.log(
    `Registered ${Object.keys(categorySeed).length} question collections.`,
  );
} else console.log('Question collections already registered.');
if (email) {
  const existingEmail = await get('/bibleParty/managerAccess/ownerEmail');
  if (existingEmail && existingEmail !== email)
    throw new Error(
      'A different manager already exists. Change access explicitly in Firebase Console.',
    );
  if (!existingEmail) await put('/bibleParty/managerAccess/ownerEmail', email);
  console.log('Approved manager email configured.');
} else console.log('Manager access awaits an approved email.');
const managerEmail = 'manager@example.com';
const managerPassword = emulator ? 'bibleparty' : process.env.BIBLE_PARTY_MANAGER_PASSWORD;
if (!managerPassword || (!emulator && managerPassword === 'bibleparty'))
  throw new Error('Set BIBLE_PARTY_MANAGER_PASSWORD to a private manager password.');
if (!emulator) {
  const authClient = new Client({
    urlPrefix: 'https://identitytoolkit.googleapis.com',
    apiVersion: 'v2',
  });
  const path = `/projects/${project}/config`;
  const result = await authClient.get(path);
  const emailSignIn = result.body.signIn?.email;
  if (!emailSignIn?.enabled || !emailSignIn?.passwordRequired) {
    await authClient.request({
      method: 'PATCH',
      path,
      queryParams: {
        updateMask: 'signIn.email.enabled,signIn.email.passwordRequired',
      },
      body: { signIn: { email: { enabled: true, passwordRequired: true } } },
    });
    console.log('Email/password sign-in enabled.');
  }
  const authorizedDomains = result.body.authorizedDomains ?? [];
  const host = 'bible-party-addis.addi78434.chatgpt.site';
  if (!authorizedDomains.includes(host)) {
    await authClient.request({
      method: 'PATCH',
      path,
      queryParams: { updateMask: 'authorizedDomains' },
      body: { authorizedDomains: [...authorizedDomains, host] },
    });
    console.log('Published game address enabled for sign-in.');
  }
  const admin = new Client({
    urlPrefix: 'https://identitytoolkit.googleapis.com',
    apiVersion: 'v1',
  });
  const created = await admin
    .request({
      method: 'POST',
      path: `/projects/${project}/accounts`,
      body: {
        email: managerEmail,
        password: managerPassword,
        emailVerified: true,
      },
    })
    .catch(async (error) => {
      if (!String(error).includes('EMAIL_EXISTS')) throw error;
      const lookup = await admin.request({
        method: 'POST',
        path: `/projects/${project}/accounts:lookup`,
        body: { email: [managerEmail] },
      });
      await admin.request({
        method: 'POST',
        path: `/projects/${project}/accounts:update`,
        body: {
          localId: lookup.body.users[0].localId,
          password: managerPassword,
          emailVerified: true,
        },
      });
      return null;
    });
  console.log(
    created
      ? 'Manager password account created.'
      : 'Manager password account updated.',
  );
} else {
  const response = await fetch(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: managerEmail,
        password: managerPassword,
        returnSecureToken: true,
      }),
    },
  ).catch(() => null);
  if (!response)
    console.log('Auth emulator is not running; password account was not created.');
  else {
    const body = await response.json();
    if (body.error?.message === 'EMAIL_EXISTS')
      console.log('Manager password account already exists in the emulator.');
    else if (body.error) throw new Error(body.error.message);
    else console.log('Manager password account created in the emulator.');
  }
}
