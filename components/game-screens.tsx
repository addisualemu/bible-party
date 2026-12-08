'use client';

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { motion } from 'motion/react';
import { EffectsToggle, useShowEffects } from '@/components/show-settings';
import { StudioStage } from '@/components/studio-stage';
import {
  MUSIC_VOLUME_KEY,
  loadMusicVolume,
  playShowCue,
  saveMusicVolume,
  tvMusicBed,
} from '@/lib/show-audio';
import { FinaleBurst } from '@/components/finale-burst';
import { CATEGORIES, DIFFICULTIES } from '@/lib/question-catalog';
import { loadCategories, loadQuestionBank } from '@/lib/question-bank';
import type { Question } from '@/lib/types';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  Crown,
  Flame,
  Home,
  LoaderCircle,
  Maximize2,
  Medal,
  Monitor,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
  Trophy,
  Users,
  WifiOff,
  X,
  Zap,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  createRoom,
  joinRoom,
  watchRoom,
  watchConnection,
  startNext,
  openAnswerWindow,
  submitAnswer,
  revealRound,
  closeRoom,
  readMeta,
  rematchRoom,
} from '@/lib/game';
import { loadPlayerProfile, savePlayerProfile } from '@/lib/player-profile';
import { identity, friendlyError } from '@/lib/firebase';
import { leaderboard } from '@/lib/scoring';
import {
  AVATARS,
  DEFAULT_SETTINGS,
  EMPTY_ROOM,
  type Category,
  type Difficulty,
  type RoomView,
  type Settings,
} from '@/lib/types';

export function Brand({ linked = true }: { linked?: boolean }) {
  const mark = (
    <>
      <span className="brand-icon">
        <BookOpen size={24} />
      </span>
      bible<span className="brand-party">party</span>
      <span className="brand-dot">✦</span>
    </>
  );
  if (!linked) return <span className="brand">{mark}</span>;
  return (
    <a className="brand" href="#">
      {mark}
    </a>
  );
}
type RoomRole = 'host' | 'display' | 'player';
const DISPLAY_SESSION = 'bible-party-display-session';
function readFirebaseSession(storage: Storage) {
  const payload: Record<string, string> = {};
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith('firebase:')) continue;
    const value = storage.getItem(key);
    if (value) payload[key] = value;
  }
  return payload;
}
function storeHostSession(payload: Record<string, string>) {
  for (const [key, value] of Object.entries(payload)) {
    if (key.startsWith('firebase:')) sessionStorage.setItem(key, value);
  }
}
function openDisplay(code: string) {
  localStorage.setItem(
    DISPLAY_SESSION,
    JSON.stringify(readFirebaseSession(sessionStorage)),
  );
  const popup = window.open(
    `${location.pathname}${location.search}#display/${code}`,
    'bible-party-display',
  );
  popup?.focus();
  if (!popup) localStorage.removeItem(DISPLAY_SESSION);
  return popup;
}
function ErrorMessage({ message }: { message: string }) {
  return message ? (
    <div className="error-banner" role="alert">
      {message}
    </div>
  ) : null;
}
function BusyIcon() {
  return <LoaderCircle size={20} className="spin" />;
}
function Picker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const labelId = `label-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className="field">
      <span className="field-label" id={labelId}>
        {label}
      </span>
      <Select
        value={value}
        onValueChange={(value) => value != null && onChange(value)}
        items={options}
      >
        <SelectTrigger className="game-select" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="game-select-menu">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const ROUND_CHOICES = [5, 10, 15, 20];
const SECOND_CHOICES = [0, 10, 20, 30];
function nearestChoice(value: number, choices: number[]) {
  return choices.reduce((best, choice) =>
    Math.abs(choice - value) < Math.abs(best - value) ? choice : best,
  );
}
function formSettings(settings: Settings): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    rounds: nearestChoice(settings.rounds, ROUND_CHOICES),
    seconds: nearestChoice(settings.seconds, SECOND_CHOICES),
  };
}

function HostSetup({ code }: { code?: string }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState('');
  const [roomReady, setRoomReady] = useState(!code);
  const [bank, setBank] = useState<Question[] | null>(null);
  const [categories, setCategories] = useState<string[]>([...CATEGORIES]);
  const [bankAttempt, setBankAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    setBank(null);
    setError('');
    void Promise.all([loadQuestionBank(), loadCategories()])
      .then(([questions, liveCategories]) => {
        if (stopped) return;
        setBank(questions);
        setCategories(liveCategories);
        setSettings((current) =>
          current.category === 'All Scripture' ||
          liveCategories.includes(current.category)
            ? current
            : { ...current, category: 'All Scripture' },
        );
      })
      .catch((e) => {
        if (!stopped) setError(friendlyError(e));
      });
    return () => {
      stopped = true;
    };
  }, [bankAttempt]);
  useEffect(() => {
    if (!code) return;
    let stopped = false;
    void (async () => {
      try {
        const [meta, id] = await Promise.all([readMeta(code), identity()]);
        if (stopped) return;
        if (!meta)
          throw new Error(
            'This room wasn’t found. Return home and check the game code.',
          );
        if (meta.hostUid !== id)
          throw new Error(
            'This room belongs to another host. Open it in the browser that created it.',
          );
        setSettings(formSettings(meta.settings));
        setRoomReady(true);
      } catch (e) {
        if (!stopped) setBlocked(friendlyError(e));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [code]);
  const available = (bank ?? []).filter(
    (q) =>
      (settings.category === 'All Scripture' ||
        q.category === settings.category) &&
      (settings.difficulty === 'mixed' || q.difficulty === settings.difficulty),
  ).length;
  async function create() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (code) {
        await rematchRoom(code, settings);
        location.hash = `host/${code}`;
      } else {
        const room = await createRoom(settings);
        location.hash = `host/${room.code}`;
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  if (code && !roomReady && !blocked)
    return (
      <main className="setup-main">
        <a className="back-link" href={`#host/${code}`}>
          <ArrowLeft size={17} /> Back to the finale
        </a>
        <section className="setup-card">
          <span className="eyebrow">THE DIRECTOR’S DESK</span>
          <h1>Set the stage.</h1>
          <p>
            <BusyIcon /> Opening this room…
          </p>
        </section>
      </main>
    );
  return (
    <main className="setup-main">
      <a className="back-link" href={code ? `#host/${code}` : '#'}>
        <ArrowLeft size={17} />{' '}
        {code ? 'Back to the finale' : 'Back to the party'}
      </a>
      <section className="setup-card">
        <span className="setup-icon">
          <Monitor size={30} />
        </span>
        <span className="eyebrow">THE DIRECTOR’S DESK</span>
        <h1>Set the stage.</h1>
        <p>Choose your questions. Get your contestants ready.</p>
        <div className="settings-grid">
          <Picker
            label="Question collection"
            value={settings.category}
            options={['All Scripture', ...categories].map((value) => ({
              value,
              label:
                value === 'All Scripture' ? 'A little of everything' : value,
            }))}
            onChange={(category) =>
              setSettings((s) => ({ ...s, category: category as Category }))
            }
          />
          <Picker
            label="Difficulty"
            value={settings.difficulty}
            options={[
              { value: 'mixed', label: 'A little of each' },
              ...DIFFICULTIES.map((value) => ({
                value,
                label: {
                  easy: 'Easy · everyone’s welcome',
                  medium: 'Medium · dig a little deeper',
                  hard: 'Hard · Bible buffs',
                  expert: 'Expert · know the details',
                }[value],
              })),
            ]}
            onChange={(difficulty) =>
              setSettings((s) => ({
                ...s,
                difficulty: difficulty as Difficulty,
              }))
            }
          />
          <Picker
            label="Questions"
            value={String(settings.rounds)}
            options={[5, 10, 15, 20].map((n) => ({
              value: String(n),
              label: `${n} questions`,
            }))}
            onChange={(rounds) =>
              setSettings((s) => ({ ...s, rounds: Number(rounds) }))
            }
          />
          <Picker
            label="Time to answer"
            value={String(settings.seconds)}
            options={[
              { value: '0', label: 'No timer' },
              ...[10, 20, 30].map((n) => ({
                value: String(n),
                label: `${n} seconds${n === 20 ? ' · classic' : ''}`,
              })),
            ]}
            onChange={(seconds) =>
              setSettings((s) => ({ ...s, seconds: Number(seconds) }))
            }
          />
        </div>
        <fieldset className="reveal-settings">
          <legend>On the TV during answer discussion</legend>
          <label><input type="checkbox" checked={settings.revealLeaderboard}
            onChange={(event) => setSettings({ ...settings, revealLeaderboard: event.target.checked })} />
            Show the leaderboard</label>
          <label><input type="checkbox" checked={settings.revealContestants}
            onChange={(event) => setSettings({ ...settings, revealContestants: event.target.checked })} />
            Show who answered correctly, incorrectly, or skipped</label>
        </fieldset>
        <div className="setup-note">
          <Sparkles size={19} />
          <span>
            {bank === null
              ? 'Loading the question bank…'
              : `${Math.min(available, settings.rounds)} unique questions`}{' '}
            · shuffled answers ·{' '}
            {settings.seconds === 0
              ? 'streak bonuses · no time limit'
              : 'speed & streak bonuses'}
            {bank !== null && available < settings.rounds && (
              <small>
                This collection has {available} questions, so we’ll play them
                all.
              </small>
            )}
          </span>
        </div>
        <ErrorMessage message={blocked || error} />
        {bank === null && error && (
          <button
            className="secondary-button full"
            onClick={() => setBankAttempt((n) => n + 1)}
          >
            Reload question bank
          </button>
        )}
        {bank !== null && available === 0 && (
          <p className="error-banner" role="status">
            No active questions match these settings. Choose another collection
            or add questions in the manager.
          </p>
        )}
        <button
          className="primary-button full"
          disabled={
            busy ||
            !!blocked ||
            bank === null ||
            available === 0 ||
            (!!code && !roomReady)
          }
          onClick={create}
        >
          {busy ? (
            <>
              <BusyIcon />{' '}
              {code ? 'Opening the next game…' : 'Opening your room…'}
            </>
          ) : code ? (
            <>
              Start the next game <ArrowRight size={20} />
            </>
          ) : (
            <>
              Create game room <ArrowRight size={20} />
            </>
          )}
        </button>
        <p className="muted-note">
          {code
            ? 'Same room, next game. Contestants who already joined stay seated. '
            : 'Next up: a code and QR for everyone to join. '}
          <a href="#questions" className="manager-text-button">
            Manage questions ↗
          </a>
        </p>
      </section>
    </main>
  );
}

function JoinSetup({ code }: { code: string }) {
  const [name, setName] = useState(() => loadPlayerProfile().name);
  const [avatar, setAvatar] = useState(() => loadPlayerProfile().avatar);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function join(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await joinRoom(code, name, avatar);
      savePlayerProfile({ name, avatar });
      location.hash = `play/${code}`;
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="setup-main join-setup">
      <a className="back-link" href="#">
        <ArrowLeft size={17} /> Different game code
      </a>
      <form className="setup-card" onSubmit={join}>
        <span className="room-pill">
          ROOM {code.slice(0, 3)} {code.slice(3)}
        </span>
        <h1>Meet our next contestant.</h1>
        <p>Choose your screen name and take the spotlight.</p>
        <label className="field-label" htmlFor="player-name">
          Your nickname
        </label>
        <input
          id="player-name"
          className="name-input"
          autoComplete="nickname"
          autoFocus
          placeholder="e.g. The Good Shepherd"
          value={name}
          onChange={(e) => setName(e.target.value)}
          minLength={2}
          maxLength={18}
          required
        />
        <span className="field-label">Choose your avatar</span>
        <div
          className="avatar-picker"
          role="group"
          aria-label="Choose your avatar"
        >
          {AVATARS.map((a, i) => (
            <button
              className={avatar === i ? 'selected' : ''}
              aria-label={`Avatar ${a}`}
              aria-pressed={avatar === i}
              type="button"
              key={a}
              onClick={() => setAvatar(i)}
            >
              {a}
            </button>
          ))}
        </div>
        <ErrorMessage message={error} />
        <button
          className="primary-button full"
          disabled={busy || name.trim().length < 2}
        >
          {busy ? (
            <>
              <BusyIcon /> Finding your seat…
            </>
          ) : (
            <>
              I’m in! <ArrowRight size={20} />
            </>
          )}
        </button>
        <p className="muted-note">Your host will start when everyone’s here.</p>
      </form>
    </main>
  );
}

function adoptHostSession() {
  const opener = window.opener as Window | null;
  if (opener && !opener.closed)
    try {
      storeHostSession(readFirebaseSession(opener.sessionStorage));
    } catch {
      /* The opener can be unreadable. The saved handoff is the backup. */
    }
  const saved = localStorage.getItem(DISPLAY_SESSION);
  localStorage.removeItem(DISPLAY_SESSION);
  if (!saved) return;
  try {
    const payload = JSON.parse(saved) as Record<string, string>;
    if (payload && typeof payload === 'object') storeHostSession(payload);
  } catch {
    /* Ignore a damaged handoff and sign in on this window’s own. */
  }
}
function useLiveRoom(code: string, host: boolean, adoptSession = false) {
  const [room, setRoom] = useState<RoomView>(EMPTY_ROOM);
  const [uid, setUid] = useState('');
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let stopped = false;
    const stops: (() => void)[] = [];
    if (adoptSession) adoptHostSession();
    setRoom(EMPTY_ROOM);
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const id = await identity();
        const meta = await readMeta(code);
        if (stopped) return;
        if (!meta)
          throw new Error(
            'This room wasn’t found. Return home and check the game code.',
          );
        if (host && meta.hostUid !== id)
          throw new Error(
            'This room belongs to another host. Open it in the browser that created it.',
          );
        if (!host && meta.hostUid === id)
          throw new Error(
            'You’re the host. Join as a player on your phone or in another browser.',
          );
        setUid(id);
        setRoom((r) => ({ ...r, meta }));
        const fail = (e: Error) => {
          if (!stopped) {
            setError(friendlyError(e));
            setLoading(false);
          }
        };
        stops.push(
          watchRoom(
            code,
            id,
            host,
            (patch) => {
              if (!stopped) {
                setRoom((r) => ({ ...r, ...patch }));
                if (patch.state) setLoading(false);
              }
            },
            fail,
          ),
        );
        stops.push(
          watchConnection(
            code,
            id,
            (value) => {
              if (!stopped) setConnected(value);
            },
            setOffset,
            fail,
          ),
        );
      } catch (e) {
        if (!stopped) {
          setError(friendlyError(e));
          setLoading(false);
        }
      }
    })();
    const timeout = setTimeout(() => {
      if (!stopped) setLoading(false);
    }, 15000);
    return () => {
      stopped = true;
      clearTimeout(timeout);
      stops.forEach((stop) => stop());
    };
  }, [code, host, adoptSession, retry]);
  return {
    room,
    uid,
    error,
    setError,
    connected,
    offset,
    loading,
    retry: () => setRetry((n) => n + 1),
  };
}
function useClock(offset: number, active: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((value) => value + 1), 100);
    return () => clearInterval(t);
  }, [active]);
  return Date.now() + offset;
}

const Scoreboard = memo(function Scoreboard({
  room,
  uid = '',
  compact = false,
  broadcast = false,
}: {
  room: RoomView;
  uid?: string;
  compact?: boolean;
  broadcast?: boolean;
}) {
  const ranked = useMemo(
    () => leaderboard(room.players, room.results),
    [room.players, room.results],
  );
  const visible = broadcast ? ranked.slice(0, 5) : ranked;
  const mine = ranked.find((row) => row.uid === uid);
  const finished = room.state?.phase === 'finished';
  const headingIcon =
    !finished || broadcast || mine?.rank === 1 ? (
      <Trophy size={21} />
    ) : mine?.rank === 2 || mine?.rank === 3 ? (
      <Medal size={21} />
    ) : null;
  return (
    <div
      className={`scoreboard ${compact ? 'compact' : ''} ${broadcast ? 'broadcast-scores' : ''}`}
    >
      <div className="section-heading">
        <h2>
          {headingIcon} {finished ? 'The final standings' : 'The leaderboard'}
        </h2>
        <span>
          {broadcast && ranked.length > 5
            ? 'TOP 5'
            : `${ranked.length} players`}
        </span>
      </div>
      <ol>
        {visible.map((row) => (
          <motion.li
            layout="position"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.35 }}
            key={row.uid}
            className={row.uid === uid ? 'its-you' : ''}
          >
            <span className={`rank rank-${row.rank}`}>
              {row.rank === 1 ? <Crown size={20} /> : row.rank}
            </span>
            <span className="player-avatar">{AVATARS[row.avatar]}</span>
            <span className="player-name">
              {row.name}
              {row.uid === uid && <small>YOU</small>}
            </span>
            <strong>
              {row.score.toLocaleString()}
              <small>pts</small>
            </strong>
          </motion.li>
        ))}
      </ol>
    </div>
  );
});

function ContestantResults({ room, index }: { room: RoomView; index: number }) {
  const players = Object.entries(room.players);
  const points = room.results[`q${index}`]?.points;
  const pageSize = 6;
  const pages = Math.ceil(players.length / pageSize);
  const [page, setPage] = useState(0);
  useEffect(() => {
    if (pages < 2) return;
    const timer = window.setInterval(() => setPage((current) => (current + 1) % pages), 8000);
    return () => window.clearInterval(timer);
  }, [pages]);
  return (
    <section className="contestant-results">
      <div className="section-heading">
        <h2>This question</h2>
        {pages > 1 && <span>{page + 1} / {pages}</span>}
      </div>
      <ul>
        {players.slice(page * pageSize, (page + 1) * pageSize).map(([id, player]) => {
          const outcome = points?.[id]?.correct ? 'Correct' : room.answers[id] ? 'Incorrect' : 'No answer';
          return (
            <li key={id}>
              <strong>{player.name}</strong>
              <span data-outcome={outcome}>{outcome}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Lobby({
  room,
  code,
  role,
  uid,
  busy,
  onStart,
  onOpenDisplay,
}: {
  room: RoomView;
  code: string;
  role: RoomRole;
  uid: string;
  busy: boolean;
  onStart: () => void;
  onOpenDisplay: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const player = room.players[uid];
  const players = Object.entries(room.players);
  if (role === 'display') players.sort(([, a], [, b]) => b.joinedAt - a.joinedAt);
  const link = `${location.origin}${location.pathname}${location.search}#join/${code}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopyError('Copy the join link shown below.');
    }
  }
  if (role === 'player')
    return (
      <main className="player-main">
        <section className="waiting-card">
          <span className="giant-avatar">{AVATARS[player?.avatar ?? 0]}</span>
          <span className="eyebrow">CONTESTANT READY</span>
          <h1>You’re in, {player?.name ?? 'friend'}!</h1>
          <p>
            Look up at the big screen.
            <br />
            Your host will start the game soon.
          </p>
          <div className="waiting-dots">
            <i />
            <i />
            <i />
          </div>
          <span className="waiting-count">
            <Users size={18} /> {players.length}{' '}
            {players.length === 1 ? 'player' : 'players'} ready to play
          </span>
        </section>
        <div className="tip-card">
          <Zap size={22} />
          <div>
            <strong>
              {room.meta?.settings.seconds === 0
                ? 'Take your time.'
                : 'Quick thinking pays off.'}
            </strong>
            <p>
              {room.meta?.settings.seconds === 0
                ? 'Correct answers earn 500 points. There’s no clock on this round. Keep a streak going for more!'
                : 'Correct answers earn 500 points, plus up to 500 for speed. Keep a streak going for more!'}
            </p>
          </div>
        </div>
      </main>
    );
  return (
    <main className="lobby-main">
      <div className="lobby-title">
        <span className="eyebrow">
          <Radio size={16} /> NOW SEATING CONTESTANTS
        </span>
        <h1>
          Who’s ready for <em>showtime?</em>
        </h1>
        <p>{role === 'display' ? 'Scan to join, or enter the room code on your phone.' : 'Scan the code. Take your place. The spotlight is waiting.'}</p>
      </div>
      <div className="lobby-grid">
        <section className="join-invite">
          <div className="qr-box">
            <QRCodeSVG
              value={link}
              size={224}
              marginSize={4}
              fgColor="#0b1530"
              title="Scan to join this Bible Party room"
            />
          </div>
          <div className="invite-copy">
            <span className="field-label">JOIN ON YOUR PHONE</span>
            <div className="big-code">
              {code.slice(0, 3)}
              <span> </span>
              {code.slice(3)}
            </div>
            {role === 'display' && (
              <p className="tv-join-address">{location.host}{location.pathname.replace(/\/$/, '')}</p>
            )}
            {role === 'host' && (
              <>
                <button className="copy-button" onClick={copy}>
                  {copied ? <Check size={17} /> : <Copy size={17} />}{' '}
                  {copied ? 'Link copied!' : 'Copy join link'}
                </button>
                <a
                  className="join-url"
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                >
                  {location.host}
                  {location.pathname}#join/{code}
                </a>
                <ErrorMessage message={copyError} />
              </>
            )}
          </div>
        </section>
        <section className="guest-list">
          <div className="section-heading">
            <h2>
              <Users size={22} /> The contestants
            </h2>
            <span className="count-badge">{players.length}</span>
          </div>
          {players.length === 0 ? (
            <div className="empty-guests">
              <span>✦</span>
              <h3>Your spotlight is waiting.</h3>
              <p>Join on your phone to appear on stage.</p>
            </div>
          ) : (
            <div className="player-chips">
              {players.map(([id, p]) => (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 20 }}
                  className="player-chip"
                  key={id}
                >
                  <span>{AVATARS[p.avatar]}</span>
                  <b>{p.name}</b>
                  <i
                    className={
                      room.presence[id]?.online ? 'online-dot' : 'offline-dot'
                    }
                    title={
                      room.presence[id]?.online ? 'Connected' : 'Reconnecting'
                    }
                  />
                  <span className="sr-only">
                    {room.presence[id]?.online ? 'Connected' : 'Reconnecting'}
                  </span>
                </motion.div>
              ))}
            </div>
          )}
        </section>
      </div>
      {role === 'host' && (
        <>
          <div className="host-launch">
            <div>
              <strong>
                {room.meta?.settings.rounds} questions <span>·</span>{' '}
                {room.meta?.settings.seconds
                  ? `${room.meta.settings.seconds}s each`
                  : 'no time limit'}
              </strong>
              <p>
                {room.meta?.settings.category} ·{' '}
                {room.meta?.settings.difficulty === 'mixed'
                  ? 'Mixed difficulty'
                  : room.meta?.settings.difficulty}
              </p>
            </div>
            <div className="host-launch-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={onOpenDisplay}
              >
                <Monitor size={19} /> Open big screen
              </button>
              <button
                className="primary-button"
                disabled={busy || !players.length}
                onClick={onStart}
              >
                {busy ? <BusyIcon /> : <Play size={19} fill="currentColor" />}{' '}
                Start the show <ArrowRight size={21} />
              </button>
            </div>
          </div>
          <p className="muted-note">
            Everyone in? Starting the game closes the room to new players.
          </p>
        </>
      )}
    </main>
  );
}

type PlayerFinaleTone = 'champion' | 'silver' | 'bronze' | 'finish' | 'quiet';

function playerFinaleTone(rank: number | undefined): PlayerFinaleTone {
  if (rank === 1) return 'champion';
  if (rank === 2) return 'silver';
  if (rank === 3) return 'bronze';
  if (rank === 4) return 'finish';
  return 'quiet';
}

const PLAYER_FINALE_COPY: Record<
  PlayerFinaleTone,
  { eyebrow: string; title: string }
> = {
  champion: { eyebrow: 'CHAMPION', title: 'You take the crown!' },
  silver: { eyebrow: 'SECOND PLACE', title: 'Silver is yours.' },
  bronze: { eyebrow: 'THIRD PLACE', title: 'Bronze is yours.' },
  finish: { eyebrow: 'THE GRAND FINALE', title: 'What a good round.' },
  quiet: { eyebrow: 'THE GRAND FINALE', title: 'Thanks for playing.' },
};

function FinaleAward({ tone }: { tone: PlayerFinaleTone }) {
  if (tone === 'champion') {
    return (
      <span className="trophy-large award-champion">
        <Crown className="award-crown" size={28} aria-hidden="true" />
        <Trophy size={48} aria-hidden="true" />
        <span className="sr-only">Champion cup</span>
      </span>
    );
  }
  if (tone === 'silver' || tone === 'bronze') {
    return (
      <span className={`trophy-large award-${tone}`}>
        <Medal size={44} aria-hidden="true" />
        <span className="sr-only">
          {tone === 'silver' ? 'Silver medal' : 'Bronze medal'}
        </span>
      </span>
    );
  }
  return null;
}

function Finale({
  room,
  uid,
  role,
  code,
  onReturn,
}: {
  room: RoomView;
  uid: string;
  role: RoomRole;
  code: string;
  onReturn?: () => void;
}) {
  const broadcast = role !== 'player';
  const ranked = leaderboard(room.players, room.results);
  const winner = ranked[0];
  const tied = ranked.filter((p) => p.rank === 1);
  const me = ranked.find((p) => p.uid === uid);
  const tone = playerFinaleTone(me?.rank);
  const copy = PLAYER_FINALE_COPY[tone];
  const burst = broadcast
    ? 'champion'
    : tone === 'champion'
      ? 'champion'
      : tone === 'silver' || tone === 'bronze'
        ? 'medal'
        : tone === 'finish'
          ? 'light'
          : 'none';
  return (
    <main
      className={`finale-main ${broadcast ? '' : `player-finale finale-${tone}`}`}
    >
      <FinaleBurst level={burst} />
      <div className="finale-heading">
        {!broadcast && <FinaleAward tone={tone} />}
        <span className="eyebrow">
          {broadcast ? 'THE GRAND FINALE' : copy.eyebrow}
        </span>
        <h1>
          {broadcast
            ? tied.length > 1
              ? role === 'display' ? `${tied.length}-way tie for first!` : 'Shared glory!'
              : `${winner?.name ?? 'Everyone'} takes the crown!`
            : copy.title}
        </h1>
        <p>
          {broadcast
            ? role === 'display' && tied.length > 1
              ? `${winner.score.toLocaleString()} points each`
              : 'Give it up for your Bible Party champions.'
            : tone === 'champion'
              ? `The cup is yours. You finished #1 with ${me?.score.toLocaleString() ?? 0} points.`
              : `You finished #${me?.rank ?? '—'} with ${me?.score.toLocaleString() ?? 0} points.`}
        </p>
      </div>
      {broadcast && winner && (
        <div className="podium">
          {[ranked[1], ranked[0], ranked[2]].filter(Boolean).map((p) => (
            <motion.div
              initial={{ opacity: 0, y: 35 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: p.position === 1 ? 0.5 : 0.15,
                duration: 0.6,
              }}
              key={p.uid}
              className={`podium-place place-${p.rank}`}
            >
              <span className="podium-avatar">{AVATARS[p.avatar]}</span>
              <strong>{p.name}</strong>
              <span>{p.score.toLocaleString()} pts</span>
              <div>
                <b>{p.rank}</b>
                {p.rank === 1 && <Crown size={30} />}
                {p.rank === 2 && (
                  <Medal className="podium-medal-silver" size={22} />
                )}
                {p.rank === 3 && (
                  <Medal className="podium-medal-bronze" size={22} />
                )}
              </div>
            </motion.div>
          ))}
        </div>
      )}
      {(role !== 'display' || ranked.length > 3) && (
        <Scoreboard room={room} uid={broadcast ? '' : uid} broadcast={broadcast} />
      )}
      {role !== 'display' && (
        <div className="finale-actions">
          {role === 'host' ? (
            <a className="primary-button" href={`#host/${code}/setup`}>
              Host another game <RefreshCw size={19} />
            </a>
          ) : (
            <button className="primary-button" type="button" onClick={onReturn}>
              Back to the party <RefreshCw size={19} />
            </button>
          )}
        </div>
      )}
    </main>
  );
}

function ActiveRoom({ code, role }: { code: string; role: RoomRole }) {
  const broadcast = role !== 'player';
  const controls = role === 'host';
  const display = role === 'display';
  const { room, uid, error, setError, connected, offset, loading, retry } =
    useLiveRoom(code, broadcast, display);
  const now = useClock(
    offset,
    !!room.state &&
      room.state.durationMs > 0 &&
      (room.state.phase === 'question' || room.state.phase === 'closing'),
  );
  const [busy, setBusy] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [returned, setReturned] = useState(false);
  const [seenPhase, setSeenPhase] = useState(room.state?.phase);
  const [submission, setSubmission] = useState<{
    index: number;
    choice: number;
    status: 'pending' | 'confirmed';
  } | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const sound = controls && soundOn;
  const [needsSoundTap, setNeedsSoundTap] = useState(false);
  const [musicVolume, setMusicVolume] = useState(1);
  const musicVolumeRef = useRef(1);
  const { effects } = useShowEffects();
  const reducedMotion = !effects;
  const questionHeading = useRef<HTMLHeadingElement>(null);
  const screenPrompt = useRef<HTMLParagraphElement>(null);
  const audioRef = useRef<AudioContext | null>(null);
  const bedRef = useRef<HTMLAudioElement | null>(null);
  const narrating = useRef(false);
  const displayWindow = useRef<Window | null>(null);
  const autoRef = useRef('');
  const revealLock = useRef(false);
  const state = room.state;
  const index = state?.index ?? -1;
  if (state?.phase !== seenPhase) {
    setSeenPhase(state?.phase);
    if (state?.phase !== 'finished') setReturned(false);
  }
  const result = room.results[`q${index}`];
  const revealLeaderboard = room.meta?.settings.revealLeaderboard ?? DEFAULT_SETTINGS.revealLeaderboard;
  const revealContestants = room.meta?.settings.revealContestants ?? DEFAULT_SETTINGS.revealContestants;
  const hasDiscussionPanel = display && (revealLeaderboard || revealContestants);
  const mine = result?.points?.[uid];
  const own = room.ownAnswers[`q${index}`];
  const ranked = useMemo(
    () => leaderboard(room.players, room.results),
    [room.players, room.results],
  );
  const me = ranked.find((p) => p.uid === uid);
  const untimed = !!state && state.durationMs <= 0;
  const remaining = !state
    ? 0
    : untimed
      ? Number.POSITIVE_INFINITY
      : Math.max(
          0,
          Math.ceil((state.startedAt + state.durationMs - now) / 1000),
        );
  const progress =
    !state || untimed
      ? 0
      : Math.max(
          0,
          Math.min(
            100,
            ((state.startedAt + state.durationMs - now) / state.durationMs) *
              100,
          ),
        );
  const reading = state?.phase === 'reading';
  const readingStart = reading ? state.startedAt : undefined;
  const voiceUrl = reading || (untimed && state?.phase === 'question') ? state?.question?.voiceUrl : undefined;
  function nextRound() {
    return startNext(code, sound || !!(displayWindow.current && !displayWindow.current.closed));
  }
  const musicBed = display ? tvMusicBed(state?.phase) : null;
  useLayoutEffect(() => {
    if (!display && !controls) return;
    const saved = loadMusicVolume();
    musicVolumeRef.current = saved;
    setMusicVolume(saved);
    if (bedRef.current) bedRef.current.volume = saved;
  }, [display, controls]);
  useEffect(() => {
    if (!display) return;
    const applySaved = (event: StorageEvent) => {
      if (event.key !== MUSIC_VOLUME_KEY) return;
      const saved = loadMusicVolume();
      musicVolumeRef.current = saved;
      if (bedRef.current) bedRef.current.volume = saved * (narrating.current ? 0.2 : 1);
    };
    window.addEventListener('storage', applySaved);
    return () => window.removeEventListener('storage', applySaved);
  }, [display]);
  useEffect(() => {
    if (!musicBed) return;
    const audio = bedRef.current ?? new Audio();
    bedRef.current = audio;
    audio.loop = true;
    audio.volume = musicVolumeRef.current;
    const next = new URL(musicBed, window.location.origin).href;
    if (audio.src !== next) audio.src = musicBed;
    let cancelled = false;
    void audio.play().then(
      () => {
        if (!cancelled) setNeedsSoundTap(false);
      },
      () => {
        if (!cancelled) setNeedsSoundTap(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [musicBed]);
  useEffect(() => {
    if (!needsSoundTap) return;
    let cancelled = false;
    const start = () => {
      const audio = bedRef.current;
      if (!audio) return;
      void audio.play().then(
        () => {
          if (!cancelled) setNeedsSoundTap(false);
        },
        () => {
          if (!cancelled) setNeedsSoundTap(true);
        },
      );
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
  }, [needsSoundTap]);
  useEffect(
    () => () => {
      const audio = bedRef.current;
      bedRef.current = null;
      if (!audio) return;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    },
    [],
  );
  useEffect(() => {
    if (!voiceUrl || (!display && (!sound || (displayWindow.current && !displayWindow.current.closed)))) return;
    const audio = new Audio(voiceUrl);
    let active = true;
    const setNarration = (playing: boolean) => {
      narrating.current = playing;
      if (bedRef.current) bedRef.current.volume = musicVolumeRef.current * (playing ? 0.2 : 1);
    };
    audio.onplaying = () => setNarration(true);
    const finish = () => {
      setNarration(false);
      if (active && readingStart !== undefined) {
        void openAnswerWindow(code, index, readingStart).catch((error) => setError(friendlyError(error)));
      }
    };
    audio.onended = audio.onerror = finish;
    audio.onwaiting = () => setNarration(false);
    const play = () => {
      window.removeEventListener('pointerdown', play);
      window.removeEventListener('keydown', play);
      void audio.play().catch((error: DOMException) => {
        if (active && error.name === 'NotAllowedError') {
          if (display) setNeedsSoundTap(true);
          window.addEventListener('pointerdown', play, { once: true });
          window.addEventListener('keydown', play, { once: true });
        } else if (active) finish();
      });
    };
    play();
    return () => {
      active = false;
      setNarration(false);
      window.removeEventListener('pointerdown', play);
      window.removeEventListener('keydown', play);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [code, index, sound, display, voiceUrl, readingStart, setError]);
  const playTone = useCallback(
    (win = true) => {
      if (!sound) return;
      try {
        const ctx =
          audioRef.current?.state !== 'closed' && audioRef.current
            ? audioRef.current
            : new AudioContext();
        audioRef.current = ctx;
        void ctx.resume();
        playShowCue(ctx, win ? 'reveal' : 'miss');
      } catch {
        /* Sound is optional. */
      }
    },
    [sound],
  );
  useEffect(() => {
    if (state?.phase === 'reveal') playTone(controls || !!mine?.correct);
  }, [state?.phase, index, controls, mine?.correct, playTone]);
  useEffect(() => {
    if (!sound || !audioRef.current) return;
    if (state?.phase === 'finished') playShowCue(audioRef.current, 'finale');
  }, [sound, state?.phase]);
  useEffect(() => {
    if (
      sound &&
      controls &&
      state?.phase === 'question' &&
      remaining > 0 &&
      remaining <= 5 &&
      audioRef.current
    )
      playShowCue(audioRef.current, 'tick');
  }, [remaining, sound, controls, state?.phase]);
  useEffect(
    () => () => {
      const context = audioRef.current;
      audioRef.current = null;
      if (context && context.state !== 'closed')
        void context.close().catch(() => {});
    },
    [],
  );
  async function action(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  const retryAfter = useRef(0);
  const reveal = useCallback(async () => {
    if (revealLock.current) return;
    revealLock.current = true;
    try {
      await revealRound(code);
    } catch (e) {
      autoRef.current = '';
      retryAfter.current = Date.now() + 3000;
      setError(friendlyError(e));
    } finally {
      revealLock.current = false;
    }
  }, [code, setError]);
  useEffect(() => {
    if (!controls || !connected || !state) return;
    const allAnswered =
      Object.keys(room.players).length > 0 &&
      Object.keys(room.answers).length >= Object.keys(room.players).length;
    const shouldReveal =
      state.phase === 'closing' ||
      (state.phase === 'question' &&
        ((!untimed && remaining === 0) || allAnswered));
    const key = `${index}-${state.phase}`;
    if (
      shouldReveal &&
      !revealLock.current &&
      Date.now() >= retryAfter.current &&
      autoRef.current !== key
    ) {
      autoRef.current = key;
      void reveal();
    }
  }, [
    controls,
    connected,
    state,
    index,
    untimed,
    remaining,
    now,
    room.answers,
    room.players,
    reveal,
  ]);
  async function answer(choice: number) {
    if (own || busy || !state || remaining === 0 || !connected) return;
    setSubmission({ index, choice, status: 'pending' });
    setBusy(true);
    setError('');
    try {
      await submitAnswer(code, index, choice);
      setSubmission({ index, choice, status: 'confirmed' });
      if (sound && audioRef.current) playShowCue(audioRef.current, 'lock');
      navigator.vibrate?.(35);
    } catch (e) {
      setSubmission(null);
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setError(
        'Fullscreen isn’t available in this browser. Use your browser’s fullscreen or cast controls.',
      );
    }
  }
  const question = state?.question;
  const longBoard = display && question && (
    question.question.length > 150 || question.options.some((option) => option.length > 55)
  );
  const showingResult = state?.phase === 'reveal';
  const pending =
    submission?.index === index && submission.status === 'pending';
  const selected =
    own?.choice ??
    (submission?.index === index ? submission.choice : undefined);
  const locked = own && !pending;
  useEffect(() => {
    if (state?.phase === 'question') {
      window.scrollTo({ top: 0, behavior: 'auto' });
      (broadcast ? questionHeading.current : screenPrompt.current)?.focus({
        preventScroll: true,
      });
    }
  }, [broadcast, index, state?.phase]);
  function showDisplay() {
    displayWindow.current = openDisplay(code);
    if (!displayWindow.current)
      setError(
        'Allow pop-ups to open the big screen, or open this show in another window on this computer.',
      );
  }
  return (
    <>
      {needsSoundTap && (
        <button type="button" className="tv-sound-prompt">
          <Volume2 size={28} /> Tap for sound
        </button>
      )}
      <StudioStage
        mood={
          state?.phase === 'reading' || state?.phase === 'closing' ? 'question' : (state?.phase ?? 'lobby')
        }
        urgent={state?.phase === 'question' && remaining <= 5}
        celebrate={broadcast || (me?.rank ?? 99) <= 4}
      />
      <div
        key={`flair-${index}-${state?.phase}`}
        className={`show-flair flair-${state?.phase ?? 'lobby'}`}
        aria-hidden="true"
      >
        <i />
        <i />
        <i />
      </div>
      <div className="sr-only" role="status" aria-live="polite">
        {state?.phase === 'question'
          ? broadcast
            ? `Question ${index + 1}. ${question?.question}`
            : `Question ${index + 1}. Read it on the big screen, then lock your answer.`
          : state?.phase === 'closing'
            ? 'Answers locked. Checking results.'
            : showingResult
              ? 'The answer is revealed.'
              : state?.phase === 'finished'
                ? 'The final results are in.'
                : ''}
      </div>
      <header className="topbar game-topbar">
        <Brand linked={!display} />
        {broadcast && (
          <span className="broadcast-label">
            <i />{' '}
            {state?.phase === 'lobby'
              ? 'STUDIO OPEN'
              : state?.phase === 'finished'
                ? 'THE FINALE'
                : 'ON AIR'}
          </span>
        )}
        <div className="room-toolbar">
          {controls && <EffectsToggle />}
          <span className="room-pill">
            ROOM {code.slice(0, 3)} {code.slice(3)}
          </span>
          {controls && (
            <label className="music-level">
              {musicVolume === 0 ? (
                <VolumeX size={18} />
              ) : (
                <Volume2 size={18} />
              )}
              <span>Music</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(musicVolume * 100)}
                aria-label="Background music volume"
                onChange={(event) => {
                  const next = saveMusicVolume(
                    Number(event.target.value) / 100,
                  );
                  musicVolumeRef.current = next;
                  setMusicVolume(next);
                }}
              />
              <span className="music-level-value">
                {Math.round(musicVolume * 100)}
              </span>
            </label>
          )}
          {controls && (
            <button
              className="quiet-button"
              type="button"
              onClick={showDisplay}
            >
              <Monitor size={18} /> Open big screen
            </button>
          )}
          {controls && (
            <button
              className="icon-button"
              onClick={fullscreen}
              aria-label="Toggle full screen"
            >
              <Maximize2 size={20} />
            </button>
          )}
          {controls && (
            <button
              className={`sound-button ${sound ? 'enabled' : ''}`}
              onClick={() => {
                if (!sound) {
                  try {
                    if (
                      !audioRef.current ||
                      audioRef.current.state === 'closed'
                    )
                      audioRef.current = new AudioContext();
                    void audioRef.current.resume();
                  } catch {}
                }
                setSoundOn((on) => !on);
              }}
              aria-pressed={sound}
              aria-label={sound ? 'Turn sound off' : 'Turn sound on'}
            >
              {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
              <span>{sound ? 'Sound on' : 'Sound off'}</span>
            </button>
          )}
          {controls && (
            <button
              className="quiet-button end-game"
              onClick={() => setEndOpen(true)}
            >
              End game
            </button>
          )}
        </div>
      </header>
      {!connected && !loading && (
        <div className="connection-banner" role="status">
          <WifiOff size={17} /> Reconnecting… Keep this page open. Answers need
          a connection.
        </div>
      )}
      {role === 'player' &&
        connected &&
        !loading &&
        state?.phase !== 'closed' &&
        room.meta &&
        !room.presence[room.meta.hostUid]?.online && (
          <div className="connection-banner" role="status">
            Your host is reconnecting. Your answers are saved.
          </div>
        )}
      {error && (
        <div className="room-error">
          <ErrorMessage message={error} />
          {!state && !display && (
            <button className="secondary-button" onClick={retry}>
              Try reconnecting <RefreshCw size={17} />
            </button>
          )}
        </div>
      )}
      {loading ? (
        <main className="loading-room">
          <BusyIcon />
          <h1>Finding your people…</h1>
        </main>
      ) : !state ? (
        <main className="loading-room">
          <h1>Let’s get you back in.</h1>
          <p>Check the code and join again, or reconnect above.</p>
          {!display && (
            <a className="primary-button" href={`#join/${code}`}>
              Join room <ArrowRight size={18} />
            </a>
          )}
        </main>
      ) : state.phase === 'closed' ? (
        <main className="loading-room">
          <BookOpen size={44} />
          <h1>That’s all for this party.</h1>
          <p>Your host has closed the room. Thanks for playing!</p>
          {!display && (
            <a className="primary-button" href="#">
              Back home <Home size={18} />
            </a>
          )}
        </main>
      ) : state.phase === 'lobby' ? (
        <Lobby
          room={room}
          code={code}
          role={role}
          uid={uid}
          busy={busy || !connected}
          onStart={() => {
            playTone();
            void action(nextRound);
          }}
          onOpenDisplay={showDisplay}
        />
      ) : state.phase === 'finished' && role === 'player' && returned ? (
        <main className="loading-room">
          <span className="room-pill">
            ROOM {code.slice(0, 3)} {code.slice(3)}
          </span>
          <h1>You’re back in the party.</h1>
          <p>Your host is setting the next game.</p>
        </main>
      ) : state.phase === 'finished' ? (
        <Finale
          room={room}
          uid={uid}
          role={role}
          code={code}
          onReturn={() => setReturned(true)}
        />
      ) : (
        <main
          className={`round-main ${role === 'player' ? 'phone-round' : 'tv-round'}${display ? ' display-round' : ''} ${showingResult ? 'round-revealed' : ''}`}
          data-long-board={longBoard || undefined}
          data-discussion={hasDiscussionPanel || undefined}
        >
          <div className="round-stage">
            <div className="round-status">
              <span className="round-number">
                QUESTION <b>{index + 1}</b>
                <span>/ {room.meta?.settings.rounds}</span>
              </span>
              {broadcast ? !hasDiscussionPanel && (
                <span className="answered-count">
                  <Users size={18} />
                  {Object.keys(room.answers).length} /{' '}
                  {Object.keys(room.players).length} answered
                </span>
              ) : (
                <span className="player-score">
                  {AVATARS[room.players[uid]?.avatar ?? 0]}{' '}
                  {me?.score.toLocaleString() ?? 0} <small>pts</small>
                </span>
              )}
            </div>
            <motion.section
              key={`question-${index}`}
              initial={display ? false : {
                opacity: 0,
                y: reducedMotion ? 0 : -24,
                rotateX: reducedMotion ? 0 : 12,
                scale: reducedMotion ? 1 : 0.97,
              }}
              animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 240, damping: 24 }}
              className={`question-stage ${showingResult ? 'revealed' : ''} ${untimed ? 'untimed' : ''}`}
            >
              <div className="question-tags">
                <span>{question?.category}</span>
                <span>{question?.difficulty}</span>
                {!display && !showingResult && untimed && (
                  <span className="open-round">No time limit</span>
                )}
                {reading && <span className="open-round">Listen to the question</span>}
                {!reading && !showingResult && !untimed && (
                  <span
                    className={`timer ${remaining <= 5 ? 'urgent' : ''}`}
                    aria-label={`${remaining} seconds remaining`}
                  >
                    <svg
                      className="timer-ring"
                      viewBox="0 0 100 100"
                      aria-hidden="true"
                    >
                      <circle
                        className="timer-ring-track"
                        cx="50"
                        cy="50"
                        r="44"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="44"
                        pathLength="100"
                        strokeDasharray="100"
                        strokeDashoffset={100 - progress}
                      />
                    </svg>
                    <b>{state.phase === 'closing' ? 0 : remaining}</b>
                    <small>SEC</small>
                  </span>
                )}
                {showingResult && (
                  <span className="reveal-label">
                    <CheckCircle2 size={16} /> ANSWER REVEALED
                  </span>
                )}
              </div>
              {broadcast ? (
                <h1 ref={questionHeading} tabIndex={-1}>
                  {question?.question}
                </h1>
              ) : (
                <p className="screen-prompt" ref={screenPrompt} tabIndex={-1}>
                  Read the question on the big screen.
                </p>
              )}
              {!reading && !showingResult && !untimed && (
                <div
                  className="timer-track"
                  role="progressbar"
                  aria-label="Time remaining"
                  aria-valuenow={Math.round(progress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div style={{ width: `${progress}%` }} />
                </div>
              )}
            </motion.section>
            {showingResult && role === 'player' && (
              <section
                className={`answer-feedback ${mine?.correct ? 'correct-feedback' : 'wrong-feedback'}`}
                aria-live="polite"
              >
                <span>
                  {mine?.correct ? (
                    <CheckCircle2 size={32} />
                  ) : (
                    <BookOpen size={32} />
                  )}
                </span>
                <div>
                  <h2>
                    {mine?.correct
                      ? 'That’s a winning answer!'
                      : own
                        ? 'A little wiser for next time.'
                        : untimed
                          ? 'The round closed before you locked in.'
                          : 'Time got away from you.'}
                  </h2>
                  <p>
                    {mine?.correct
                      ? `+${mine.points.toLocaleString()} points`
                      : 'The next question is a fresh start.'}
                    {(mine?.streak ?? 0) > 1 && (
                      <b>
                        <Flame size={16} />
                        {mine?.streak} in a row
                      </b>
                    )}
                  </p>
                  {mine?.correct && (
                    <small>
                      500 correct
                      {untimed ? '' : ` + ${mine.speedBonus} speed`} +{' '}
                      {mine.streakBonus} streak
                    </small>
                  )}
                </div>
              </section>
            )}
            {role === 'player' && !showingResult && (locked || pending) && (
              <div className="locked-message" role="status">
                {pending ? <BusyIcon /> : <CheckCircle2 size={28} />}
                <div>
                  <strong>
                    {pending ? 'Sending your answer…' : 'Answer locked in!'}
                  </strong>
                  <p>
                    {pending
                      ? 'Hang tight for confirmation.'
                      : 'Eyes on the big screen. Let’s see how you did.'}
                  </p>
                </div>
              </div>
            )}
            {role === 'player' &&
              !reading && !showingResult &&
              !own &&
              !pending &&
              remaining === 0 && (
              <div className="locked-message" role="status">
                <Clock3 size={26} />
                <div>
                  <strong>Time’s up!</strong>
                  <p>Let’s see the answer.</p>
                </div>
              </div>
            )}
            {role === 'player' &&
              state.phase === 'question' &&
              !locked &&
              !pending &&
              remaining > 0 && (
                <p className="controller-hint">
                  <Zap size={16} />{' '}
                  {untimed
                    ? 'No time limit. Tap once to lock your answer.'
                    : 'Tap once to lock your answer.'}
                </p>
              )}
            {role === 'player' && state.phase === 'closing' && (
              <p className="controller-hint" role="status">
                <BusyIcon /> Answers locked. The results are coming in…
              </p>
            )}
            <div className="answers-grid">
              {question?.options.map((option, i) => {
                const correct = showingResult && result?.correctIndex === i;
                const chosen = selected === i;
                const css = `answer-tile answer-${i} ${correct ? 'correct-option' : ''} ${showingResult && !correct ? 'dimmed' : ''} ${chosen ? 'chosen' : ''}`;
                const content = (
                  <>
                    <span className="answer-letter">
                      {['A', 'B', 'C', 'D'][i]}
                    </span>
                    <span>{option}</span>
                    {controls && showingResult && correct && (
                      <span className="correct-label">CORRECT ANSWER</span>
                    )}
                    {correct && (
                      <CheckCircle2 className="answer-check" size={25} />
                    )}{' '}
                    {role === 'player' && chosen && !correct && (
                      <span className="your-pick">
                        {pending ? 'SENDING' : 'YOUR PICK'}
                      </span>
                    )}
                  </>
                );
                return broadcast ? (
                  <motion.div
                    initial={display ? false : {
                      opacity: 0,
                      x: reducedMotion ? 0 : i % 2 ? 35 : -35,
                      scale: reducedMotion ? 1 : 0.95,
                    }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    transition={{
                      delay: reducedMotion ? 0 : i * 0.045,
                      duration: 0.25,
                    }}
                    className={css}
                    key={`${index}-${i}`}
                  >
                    {content}
                  </motion.div>
                ) : (
                  <button
                    className={css}
                    key={`${index}-${i}`}
                    disabled={
                      busy ||
                      !!own ||
                      state.phase !== 'question' ||
                      remaining === 0 ||
                      !connected
                    }
                    onClick={() => void answer(i)}
                    aria-pressed={chosen}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
            {controls && !showingResult && (
              <div
                className="contestant-rail"
                aria-label="Contestant answer status"
              >
                <span className="rail-label">
                  {state.phase === 'closing'
                    ? 'ANSWERS LOCKED'
                    : 'IN THE SPOTLIGHT'}
                </span>
                <div>
                  {Object.entries(room.players)
                    .slice(0, 10)
                    .map(([id, player]) => (
                      <span
                        key={id}
                        className={`contestant-light ${room.answers[id] ? 'has-answered' : ''}`}
                        title={`${player.name}: ${room.answers[id] ? 'Answer locked' : 'Thinking'}`}
                      >
                        <span>{AVATARS[player.avatar]}</span>
                        {room.answers[id] && <Check size={12} />}
                        <span className="sr-only">
                          {player.name}:{' '}
                          {room.answers[id] ? 'Answer locked' : 'Thinking'}
                        </span>
                      </span>
                    ))}
                  {Object.keys(room.players).length > 10 && (
                    <span className="extra-contestants">
                      +{Object.keys(room.players).length - 10}
                    </span>
                  )}
                </div>
                {controls && (
                  <span className="rail-caption">
                    {state.phase === 'closing'
                      ? 'The results are coming in…'
                      : !untimed && remaining <= 5
                        ? 'Final seconds. Lock it in!'
                        : untimed
                          ? 'No time limit. Answer when you’re ready.'
                          : 'Watch the screen. Answer on your phone.'}
                  </span>
                )}
              </div>
            )}
            {showingResult && result && (
              <section className="verse-reveal">
                <BookOpen size={24} />
                <div>
                  {display ? (
                    <strong className="verse-reference">
                      {result.reference}
                    </strong>
                  ) : (
                    <a
                      href={`https://www.biblegateway.com/passage/?search=${encodeURIComponent(result.reference)}&version=KJV`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {result.reference} <ArrowRight size={15} />
                    </a>
                  )}
                  <p>{result.explanation}</p>
                </div>
              </section>
            )}
            {controls ? (
              <div className="host-round-actions">
                <span>
                  {showingResult
                    ? 'The scores are in. Ready for the next round?'
                    : reading
                      ? 'The answer timer starts when the narration finishes.'
                    : state.phase === 'closing'
                      ? 'Answers locked. Checking the scores…'
                      : untimed
                        ? 'No time limit. Reveal the answer when you’re ready.'
                        : 'Look at the big screen. Answer on your phone.'}
                </span>
                {showingResult ? (
                  <button
                    className="primary-button"
                    disabled={busy || !connected}
                    onClick={() => void action(nextRound)}
                  >
                    {busy ? (
                      <BusyIcon />
                    ) : index + 1 === (room.meta?.settings.rounds ?? 0) ? (
                      <Trophy size={20} />
                    ) : (
                      <ArrowRight size={20} />
                    )}{' '}
                    {index + 1 === (room.meta?.settings.rounds ?? 0)
                      ? 'The final results'
                      : 'Next question'}
                  </button>
                ) : (
                  <button
                    className="secondary-button"
                    disabled={busy || !connected}
                    onClick={() => void action(reading ? () => openAnswerWindow(code, index, state.startedAt) : reveal)}
                  >
                    {reading ? 'Start answer timer' : 'Reveal answer'} <ArrowRight size={18} />
                  </button>
                )}
              </div>
            ) : (
              role === 'player' &&
              showingResult && (
                <p className="muted-note">
                  Your host will take you to the next round.
                </p>
              )
            )}
          </div>
          {hasDiscussionPanel && !showingResult && (
            <aside className="live-answer-count">
              <h2>Answers received</h2>
              <strong>{Object.keys(room.answers).length} / {Object.keys(room.players).length}</strong>
              <progress aria-label="Answers received" value={Object.keys(room.answers).length}
                max={Math.max(1, Object.keys(room.players).length)} />
            </aside>
          )}
          {hasDiscussionPanel && showingResult && (
            <aside className="discussion-panels">
              {revealLeaderboard && <Scoreboard room={room} broadcast />}
              {revealContestants && result && room.answersIndex === index && (
                <ContestantResults key={index} room={room} index={index} />
              )}
            </aside>
          )}
          {showingResult && !display && (
            <Scoreboard
              room={room}
              uid={broadcast ? '' : uid}
              compact
              broadcast={broadcast}
            />
          )}
        </main>
      )}
      {controls && (
      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent className="game-dialog">
          <DialogTitle>End the show?</DialogTitle>
          <DialogDescription>
            This will close the room for everyone. You can always start a new
            party.
          </DialogDescription>
          <div className="dialog-actions">
            <button
              className="secondary-button"
              onClick={() => setEndOpen(false)}
            >
              Keep playing
            </button>
            <button
              className="primary-button"
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  await closeRoom(code);
                  setEndOpen(false);
                })
              }
            >
              End game
            </button>
          </div>
        </DialogContent>
      </Dialog>
      )}
    </>
  );
}

export default function GameScreens({ route }: { route: string }) {
  const [kind, code, extra] = route.replace(/^#\/?/, '').split('/');
  const roomCode = /^\d{6}$/.test(code ?? '') ? code : '';
  if (
    (kind === 'host' || kind === 'play' || kind === 'display') &&
    roomCode &&
    !extra
  ) {
    const role: RoomRole =
      kind === 'host' ? 'host' : kind === 'display' ? 'display' : 'player';
    return (
      <div
        className={`app-shell ${kind === 'host' ? 'host-shell' : kind === 'display' ? 'display-shell' : 'player-shell'}`}
      >
        <ActiveRoom key={`${kind}-${roomCode}`} code={roomCode} role={role} />
      </div>
    );
  }
  return (
    <div className="app-shell">
      <StudioStage />
      <header className="topbar">
        <Brand />
        <span className="quiet-button">
          <Sparkles size={18} /> Let’s make it a show
        </span>
      </header>
      {kind === 'host' && roomCode && extra === 'setup' ? (
        <HostSetup code={roomCode} />
      ) : kind === 'host' && !code ? (
        <HostSetup />
      ) : kind === 'join' && roomCode ? (
        <JoinSetup code={roomCode} />
      ) : (
        <main className="loading-room">
          <h1>That link doesn’t look right.</h1>
          <a className="primary-button" href="#">
            Back to the party
          </a>
        </main>
      )}
    </div>
  );
}
