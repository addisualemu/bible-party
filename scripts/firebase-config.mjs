import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { getGlobalDefaultAccount } = require('firebase-tools/lib/auth');
const { requireAuth } = require('firebase-tools/lib/requireAuth');
const { Client } = require('firebase-tools/lib/apiv2');
const account = getGlobalDefaultAccount();
if (!account) throw new Error('Sign in with firebase login first.');
await requireAuth({
  project: 'notification-4194f',
  ...account,
  nonInteractive: true,
});
const client = new Client({
  urlPrefix: 'https://identitytoolkit.googleapis.com',
  apiVersion: 'v2',
});
const path = '/projects/notification-4194f/config';
const result = await client.get(path);
console.log(
  JSON.stringify({
    anonymousEnabled: result.body.signIn?.anonymous?.enabled ?? false,
    authorizedDomains: result.body.authorizedDomains ?? [],
  }),
);
if (
  process.argv.includes('--enable-anonymous') &&
  !result.body.signIn?.anonymous?.enabled
) {
  await client.patch(path, {
    queryParams: { updateMask: 'signIn.anonymous.enabled' },
    body: { signIn: { anonymous: { enabled: true } } },
  });
  console.log('Anonymous sign-in enabled.');
}
