# Bible Party

A browser multiplayer Bible trivia game with a TV host view and individual phone controllers. Uses the dedicated Firebase project `notification-4194f` and Realtime Database; no game server or Cloud Functions are required.

## Play

1. Open the app on a laptop connected to a TV and choose **Host a game**.
2. Pick a collection, difficulty, length, and answer time. Share the displayed QR or join link.
3. Players use their own mobile browsers, choose a nickname and avatar, and wait in the lobby.
4. The host starts. Answers lock once accepted by Firebase. A round reveals when everyone answers, time expires, or the host chooses **Reveal answer**.
5. The host advances after each reference and leaderboard. The last question ends with a podium. Ties share the same rank.

Keep the host page open. Refreshing the same tab resumes its room. Anonymous identities use session persistence: opening a new tab or clearing browser storage can create a new identity. The host can use another phone/browser to participate.

## Question manager

Open **Question manager** from the home page or go to `#questions`. Enter your configured manager password. Manager sign-in is separate from the anonymous identity used for gameplay.

- Search by question, answer, ID, or passage; filter by collection, difficulty, and active/paused status.
- Create and edit four-choice questions, select the correct answer, and add a passage and explanation. Pause a question to exclude it from new games, or delete it after confirmation.
- Import a `.json` file or paste JSON, preview row-level errors and changes, then save the whole batch atomically. Existing IDs are skipped by default; choose **Update questions with matching IDs** to replace them. Questions omitted from a batch are preserved.
- Export all questions or the filtered list. The importer includes a downloadable example. Accepted shapes are an array or `{ "questions": [...] }`.

Each question has `id`, `category`, `difficulty`, `question`, `options` (four strings), `correctIndex` (0–3), `reference`, `explanation`, and optional `enabled` (defaults to true). Collections live at `/bibleParty/categories` and appear in the host picker. Importing or saving a question with a new collection name registers it automatically (append-only; manager only). Difficulties are `easy`, `medium`, `hard`, and `expert`. Batches allow 500 questions / 2 MB; the editor supports a bank of up to 1,000 questions. IDs must be 1–40 letters, digits, underscores, or hyphens. Unknown fields and duplicate question text are rejected.

The bank lives at `/bibleParty/questionBank`. New rooms copy the active bank into their private deck, so later edits never change a running game. A missing bank falls back to bundled questions; an intentionally empty bank stays empty.

Initial setup uses the current Firebase CLI login. Set the BIBLE_PARTY_MANAGER_PASSWORD environment variable to your private password before running setup.

```sh
node scripts/setup-question-manager.mjs --email approved-manager@example.com
npx firebase deploy --only database --project notification-4194f
```

The question manager signs in as `manager@example.com` with the configured password. Email/password authentication must be enabled. Database rules allow only that password account to edit the bank. Anonymous hosts can read the shared bank but cannot edit it. Catalog saves use revision checks to prevent silently overwriting simultaneous edits.

`node scripts/setup-question-manager.mjs --emulator` initializes only the local emulator's `notification-4194f` namespace. The question manager itself always uses the live project, including on `?emulator=1`.

## Question narration

1. For an existing installation, rotate the previously bundled manager password using the setup command above before enabling voice generation.
2. Enable the default Firebase Storage bucket and billing for Cloud Functions. Run `npm install --prefix functions` and `npx firebase functions:secrets:set GEMINI_API_KEY`. Supply a Gemini API key with access to Gemini Flash-Lite TTS.
3. Run `npm run build`, then `npx firebase deploy --only "functions:bible-party-voice,database,hosting"`. The function uses the default project's database and Storage bucket. Its runtime service account needs read/write access to both.
4. In Question manager, use the microphone on one active question or **Generate missing voices** for all active questions that match your current filters. The button displays the number of recordings needed across all result pages. Keep the page open during bulk generation. Completed recordings survive retries. Editing the question or any choice makes it eligible for a new recording.

If the browser reports a CORS preflight error, deploy the callable with `npx firebase deploy --only functions:bible-party-voice --project notification-4194f`. The callable accepts browser preflight and checks the Firebase manager account before generating audio.

Recorded questions use the shuffled choice order from their recording. Other questions shuffle each time a room builds its deck. The host plays narration automatically. Players can enable it with **Sound on**. The separate big screen stays silent to avoid echo. Muting or leaving a question stops its recording. A missing recording or a browser that blocks playback leaves the round silent.

## Develop

```sh
nvm install
nvm use
npm install
npm run dev -- --host 0.0.0.0 --port 5180
npm run typecheck
npm test
npm run build
```

The app exports static assets to `dist/client`. Hash routes (`#host`, `#host/123456`, `#join/123456`, `#play/123456`) work on static hosting without server rewrites. Use HTTPS for full browser functionality. Copy `.env.example` to `.env` and set `NEXT_PUBLIC_FIREBASE_CONFIG`. That value is public client configuration, not an administrator credential. Anonymous Authentication must be enabled.

## Deploy

The dedicated project `notification-4194f` is set in `.firebaserc`. Hosting serves the static client build from `dist/client`.

```sh
npm run deploy
```

That builds the app and publishes it to https://notification-4194f.web.app and https://notification-4194f.firebaseapp.com. Database rules are unchanged by that command. To publish rules separately:

```sh
npm run deploy:rules
```

Preview the production build locally with `npx firebase emulators:start --only hosting` after `npm run build`.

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
