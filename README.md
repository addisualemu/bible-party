# Bible Party

A browser multiplayer Bible trivia game with a TV host view and individual phone controllers. Uses the dedicated Firebase project `notification-4194f` and Realtime Database; no game server or Cloud Functions are required.

## Play

1. Open the app on a laptop connected to a TV and choose **Host a game**.
2. Pick a collection, difficulty, length, and answer time. Share the displayed QR or join link.
3. Players use their own mobile browsers, choose a nickname and avatar, and wait in the lobby.
4. The host starts. Answers lock once accepted by Firebase. A round reveals when everyone answers, time expires, or the host chooses **Reveal answer**.
5. The host advances after each reference and leaderboard. The last question ends with a podium. Ties share the same rank.

Keep the host page open. Refreshing the same tab resumes its room. Anonymous identities use session persistence: opening a new tab or clearing browser storage can create a new identity. The host can use another phone/browser to participate.

## Develop

```sh
npm install
npm run dev -- --host 0.0.0.0 --port 5180
npm run typecheck
npm test
npm run build
```

The app exports static assets to `dist/client`. Hash routes (`#host`, `#host/123456`, `#join/123456`, `#play/123456`) work on static hosting without server rewrites. Use HTTPS for full browser functionality. The Firebase web configuration in `lib/firebase.ts` is public client configuration, not an administrator credential. Anonymous Authentication must be enabled.

## Database and tests

All game data lives under `/bibleParty/rooms/{code}`. The host owns state transitions and scoring. Players can create only their own lobby membership and one immutable answer per question. Server timestamps and rule deadlines enforce answer timing. Results and state publish atomically. Per-connection presence avoids old disconnect events overwriting new sessions.

`database.rules.json` denies access outside this game. **It is intended for a dedicated database.** Deploying it replaces existing rules, so do not deploy it to a shared project without reviewing its other applications.

```sh
npx firebase emulators:start --only database,auth --project demo-bible-party
npm run test:rules
```

`npm run test:live` uses the configured live Firebase project for a temporary game and removes its test room and anonymous accounts afterward. It exercises the same server-clock metadata reader as room creation, in addition to multiplayer delivery and access controls.

The rule suite verifies the full two-player game, private answers, duplicate and malformed submissions, ownership, deadlines, expiry, presence, and result bounds. Tests reset only the `demo-bible-party` emulator namespace. An optional browser emulator mode is available on localhost using `?emulator=1`; use separate browser profiles for players. That mode uses the configured Firebase project namespace, so run its emulators with `--project notification-4194f` when using the UI.

After reviewing the dedicated project selection:

```sh
npx firebase deploy --only database --project notification-4194f
```

## Game content and limits

- 36 original questions, balanced across three collections and three difficulty levels. Every reveal has a passage reference and explanation. Selected collections cap the round count to available unique questions.
- A correct answer gives 500 points, up to 500 for speed, and 100 per additional consecutive correct answer (streak bonus capped at 500).
- Rooms expire after 12 hours. Expiry blocks gameplay access; it does not delete stored data. Remove expired rooms periodically using an authorized Firebase admin workflow.
- This is a friendly party game with a trusted host. The bundled question bank can be inspected by a technical player. It is not designed for prizes or adversarial competition.
- Optional WebMCP tools reuse room creation/join actions in supporting browsers. No supported WebMCP validation context was available during this build, so that optional integration is not verified.

The existing Metroforge app in the parent workspace is separate and is not required to run Bible Party.
