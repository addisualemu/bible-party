import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getDatabase, ref, set, serverTimestamp } from 'firebase/database';

const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const raw = env.match(/NEXT_PUBLIC_FIREBASE_CONFIG=(.+)/)?.[1];
if (!raw) throw new Error('Missing Firebase config');
const code = process.argv[2];
if (!/^\d{6}$/.test(code ?? '')) throw new Error('Pass a 6-digit room code');

const app = initializeApp(JSON.parse(raw), 'player-join');
const cred = await signInAnonymously(getAuth(app));
await set(ref(getDatabase(app), `bibleParty/rooms/${code}/players/${cred.user.uid}`), {
  name: 'Guest',
  avatar: 1,
  joinedAt: serverTimestamp(),
});
console.log('joined');
