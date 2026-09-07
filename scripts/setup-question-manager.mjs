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
if (email) {
  const existingEmail = await get('/bibleParty/managerAccess/ownerEmail');
  if (existingEmail && existingEmail !== email)
    throw new Error(
      'A different manager already exists. Change access explicitly in Firebase Console.',
    );
  if (!existingEmail) await put('/bibleParty/managerAccess/ownerEmail', email);
  console.log('Approved manager email configured.');
} else console.log('Manager access awaits an approved Google email.');
if (!emulator) {
  const authClient = new Client({
    urlPrefix: 'https://identitytoolkit.googleapis.com',
    apiVersion: 'v2',
  });
  const path = `/projects/${project}/config`;
  const result = await authClient.get(path);
  const authorizedDomains = result.body.authorizedDomains ?? [];
  const host = 'bible-party-addis.addi78434.chatgpt.site';
  if (!authorizedDomains.includes(host)) {
    await authClient.request({
      method: 'PATCH',
      path,
      queryParams: { updateMask: 'authorizedDomains' },
      body: { authorizedDomains: [...authorizedDomains, host] },
    });
    console.log('Published game address enabled for Google sign-in.');
  }
}
