'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  submitAnswer,
  revealRound,
  closeRoom,
  readMeta,
} from '@/lib/game';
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

export function Brand() {
  return (
    <a className="brand" href="#">
      <span className="brand-icon">
        <BookOpen size={24} />
      </span>
      bible<span className="brand-party">party</span>
      <span className="brand-dot">✦</span>
    </a>
  );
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

function HostSetup() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const available =
    (settings.category === 'All Scripture' ? 36 : 12) /
    (settings.difficulty === 'mixed' ? 1 : 3);
  async function create() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const room = await createRoom(settings);
      location.hash = `host/${room.code}`;
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="setup-main">
      <a className="back-link" href="#">
        <ArrowLeft size={17} /> Back to the party
      </a>
      <section className="setup-card">
        <span className="setup-icon">
          <Monitor size={30} />
        </span>
        <span className="eyebrow">YOU’RE THE HOST</span>
        <h1>Make it your game.</h1>
        <p>Pick the questions. We’ll bring the friendly competition.</p>
        <div className="settings-grid">
          <Picker
            label="Question collection"
            value={settings.category}
            options={[
              'All Scripture',
              'Old Testament',
              'New Testament',
              'Life of Jesus',
            ].map((value) => ({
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
              { value: 'easy', label: 'Easy · everyone’s welcome' },
              { value: 'medium', label: 'Medium · dig a little deeper' },
              { value: 'hard', label: 'Hard · Bible buffs' },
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
            options={[10, 20, 30].map((n) => ({
              value: String(n),
              label: `${n} seconds${n === 20 ? ' · classic' : ''}`,
            }))}
            onChange={(seconds) =>
              setSettings((s) => ({ ...s, seconds: Number(seconds) }))
            }
          />
        </div>
        <div className="setup-note">
          <Sparkles size={19} />
          <span>
            {Math.min(available, settings.rounds)} unique questions · shuffled
            answers · speed & streak bonuses
            {available < settings.rounds && (
              <small>
                This collection has {available} questions, so we’ll play them
                all.
              </small>
            )}
          </span>
        </div>
        <ErrorMessage message={error} />
        <button
          className="primary-button full"
          disabled={busy}
          onClick={create}
        >
          {busy ? (
            <>
              <BusyIcon /> Opening your room…
            </>
          ) : (
            <>
              Create game room <ArrowRight size={20} />
            </>
          )}
        </button>
        <p className="muted-note">
          Next up: a code and QR for everyone to join.
        </p>
      </section>
    </main>
  );
}

function JoinSetup({ code }: { code: string }) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function join(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await joinRoom(code, name, avatar);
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
        <h1>Hey, who’s playing?</h1>
        <p>Pick a name and a little personality.</p>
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

function useLiveRoom(code: string, host: boolean) {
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
  }, [code, host, retry]);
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
function useClock(offset: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  return now + offset;
}

function Scoreboard({
  room,
  uid = '',
  compact = false,
}: {
  room: RoomView;
  uid?: string;
  compact?: boolean;
}) {
  const ranked = leaderboard(room.players, room.results);
  return (
    <div className={`scoreboard ${compact ? 'compact' : ''}`}>
      <div className="section-heading">
        <h2>
          <Trophy size={21} />{' '}
          {room.state?.phase === 'finished'
            ? 'The final standings'
            : 'The leaderboard'}
        </h2>
        <span>{ranked.length} players</span>
      </div>
      <ol>
        {ranked.map((row) => (
          <li key={row.uid} className={row.uid === uid ? 'its-you' : ''}>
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
          </li>
        ))}
      </ol>
    </div>
  );
}

function Lobby({
  room,
  code,
  host,
  uid,
  busy,
  onStart,
}: {
  room: RoomView;
  code: string;
  host: boolean;
  uid: string;
  busy: boolean;
  onStart: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const player = room.players[uid];
  const players = Object.entries(room.players);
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
  if (!host)
    return (
      <main className="player-main">
        <section className="waiting-card">
          <span className="giant-avatar">{AVATARS[player?.avatar ?? 0]}</span>
          <span className="eyebrow">YOU’RE ON THE GUEST LIST</span>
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
            <strong>Quick thinking pays off.</strong>
            <p>
              Correct answers earn 500 points, plus up to 500 for speed. Keep a
              streak going for more!
            </p>
          </div>
        </div>
      </main>
    );
  return (
    <main className="lobby-main">
      <div className="lobby-title">
        <span className="eyebrow">
          <Radio size={16} /> THE ROOM IS OPEN
        </span>
        <h1>Come on in.</h1>
        <p>Scan the QR code or open the join link on your phone.</p>
      </div>
      <div className="lobby-grid">
        <section className="join-invite">
          <div className="qr-box">
            <QRCodeSVG
              value={link}
              size={178}
              marginSize={2}
              fgColor="#302050"
              title="Scan to join this Bible Party room"
            />
          </div>
          <div className="invite-copy">
            <span className="field-label">YOUR GAME CODE</span>
            <div className="big-code">
              {code.slice(0, 3)}
              <span> </span>
              {code.slice(3)}
            </div>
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
              {location.host}/#join/{code}
            </a>
            <ErrorMessage message={copyError} />
          </div>
        </section>
        <section className="guest-list">
          <div className="section-heading">
            <h2>
              <Users size={22} /> The gathering
            </h2>
            <span className="count-badge">{players.length}</span>
          </div>
          {players.length === 0 ? (
            <div className="empty-guests">
              <span>✦</span>
              <h3>Good company incoming.</h3>
              <p>Players will appear here as they join.</p>
            </div>
          ) : (
            <div className="player-chips">
              {players.map(([id, p]) => (
                <div className="player-chip" key={id}>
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
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <div className="host-launch">
        <div>
          <strong>
            {room.meta?.settings.rounds} questions <span>·</span>{' '}
            {room.meta?.settings.seconds}s each
          </strong>
          <p>
            {room.meta?.settings.category} ·{' '}
            {room.meta?.settings.difficulty === 'mixed'
              ? 'Mixed difficulty'
              : room.meta?.settings.difficulty}
          </p>
        </div>
        <button
          className="primary-button"
          disabled={busy || !players.length}
          onClick={onStart}
        >
          {busy ? <BusyIcon /> : <Play size={19} fill="currentColor" />} Let’s
          play <ArrowRight size={21} />
        </button>
      </div>
      <p className="muted-note">
        Everyone in? Starting the game closes the room to new players.
      </p>
    </main>
  );
}

function Finale({
  room,
  uid,
  host,
}: {
  room: RoomView;
  uid: string;
  host: boolean;
}) {
  const ranked = leaderboard(room.players, room.results);
  const winner = ranked[0];
  const tied = ranked.filter((p) => p.rank === 1);
  const me = ranked.find((p) => p.uid === uid);
  return (
    <main className={`finale-main ${host ? '' : 'player-finale'}`}>
      <div className="celebration" aria-hidden="true">
        {Array.from({ length: 22 }, (_, i) => (
          <i
            key={i}
            style={{
              left: `${(i * 47) % 100}%`,
              animationDelay: `${(i % 7) * 0.25}s`,
              background: ['#7047eb', '#addd79', '#e6b440', '#ed869f'][i % 4],
              transform: `rotate(${i * 31}deg)`,
            }}
          />
        ))}
      </div>
      <div className="finale-heading">
        <span className="trophy-large">
          <Trophy size={42} />
        </span>
        <span className="eyebrow">THAT’S A WRAP</span>
        <h1>
          {host
            ? tied.length > 1
              ? 'Shared glory!'
              : `${winner?.name ?? 'Everyone'} takes the crown!`
            : me?.rank === 1
              ? 'You take the crown!'
              : 'What a good round.'}
        </h1>
        <p>
          {host
            ? 'A little wiser. A little closer. Thanks for playing together.'
            : `You finished #${me?.rank ?? '—'} with ${me?.score.toLocaleString() ?? 0} points.`}
        </p>
      </div>
      {host && winner && (
        <div className="podium">
          {[ranked[1], ranked[0], ranked[2]].filter(Boolean).map((p) => (
            <div key={p.uid} className={`podium-place place-${p.position}`}>
              <span className="podium-avatar">{AVATARS[p.avatar]}</span>
              <strong>{p.name}</strong>
              <span>{p.score.toLocaleString()} pts</span>
              <div>
                <b>{p.rank}</b>
                {p.rank === 1 && <Crown size={30} />}
              </div>
            </div>
          ))}
        </div>
      )}
      <Scoreboard room={room} uid={host ? '' : uid} />
      <div className="finale-actions">
        <a className="primary-button" href={host ? '#host' : '#'}>
          {host ? 'Host another game' : 'Back to the party'}{' '}
          <RefreshCw size={19} />
        </a>
      </div>
    </main>
  );
}

function ActiveRoom({ code, host }: { code: string; host: boolean }) {
  const { room, uid, error, setError, connected, offset, loading, retry } =
    useLiveRoom(code, host);
  const now = useClock(offset);
  const [busy, setBusy] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [submission, setSubmission] = useState<{
    index: number;
    choice: number;
    status: 'pending' | 'confirmed';
  } | null>(null);
  const [sound, setSound] = useState(false);
  const audioRef = useRef<AudioContext | null>(null);
  const autoRef = useRef('');
  const revealLock = useRef(false);
  const state = room.state;
  const index = state?.index ?? -1;
  const result = room.results[`q${index}`];
  const mine = result?.points?.[uid];
  const own = room.ownAnswers[`q${index}`];
  const ranked = leaderboard(room.players, room.results);
  const me = ranked.find((p) => p.uid === uid);
  const remaining = state
    ? Math.max(0, Math.ceil((state.startedAt + state.durationMs - now) / 1000))
    : 0;
  const progress = state
    ? Math.max(
        0,
        Math.min(
          100,
          ((state.startedAt + state.durationMs - now) / state.durationMs) * 100,
        ),
      )
    : 0;
  const playTone = useCallback(
    (win = true) => {
      if (!sound) return;
      try {
        const ctx = audioRef.current ?? new AudioContext();
        audioRef.current = ctx;
        void ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(win ? 523 : 220, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(
          win ? 880 : 165,
          ctx.currentTime + 0.2,
        );
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch {
        /* Sound is optional. */
      }
    },
    [sound],
  );
  useEffect(() => {
    if (state?.phase === 'reveal') playTone(host || !!mine?.correct);
  }, [state?.phase, index, host, mine?.correct, playTone]);
  useEffect(
    () => () => {
      void audioRef.current?.close();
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
    if (!host || !connected || !state) return;
    const allAnswered =
      Object.keys(room.players).length > 0 &&
      Object.keys(room.answers).length >= Object.keys(room.players).length;
    const shouldReveal =
      state.phase === 'closing' ||
      (state.phase === 'question' && (remaining === 0 || allAnswered));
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
    host,
    connected,
    state,
    index,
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
  const showingResult = state?.phase === 'reveal';
  const pending =
    submission?.index === index && submission.status === 'pending';
  const selected =
    own?.choice ??
    (submission?.index === index ? submission.choice : undefined);
  const locked = own && !pending;
  return (
    <>
      <header className="topbar game-topbar">
        <Brand />
        <div className="room-toolbar">
          <span className="room-pill">
            ROOM {code.slice(0, 3)} {code.slice(3)}
          </span>
          {host && (
            <button
              className="icon-button"
              onClick={fullscreen}
              aria-label="Toggle full screen"
            >
              <Maximize2 size={20} />
            </button>
          )}
          <button
            className={`sound-button ${sound ? 'enabled' : ''}`}
            onClick={() => {
              if (!sound) {
                try {
                  audioRef.current ??= new AudioContext();
                  void audioRef.current.resume();
                } catch {}
              }
              setSound(!sound);
            }}
            aria-pressed={sound}
          >
            {sound ? '♪ Sound on' : '♪ Sound off'}
          </button>
          {host && (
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
      {!host &&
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
          {!state && (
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
          <a className="primary-button" href={`#join/${code}`}>
            Join room <ArrowRight size={18} />
          </a>
        </main>
      ) : state.phase === 'closed' ? (
        <main className="loading-room">
          <BookOpen size={44} />
          <h1>That’s all for this party.</h1>
          <p>Your host has closed the room. Thanks for playing!</p>
          <a className="primary-button" href="#">
            Back home <Home size={18} />
          </a>
        </main>
      ) : state.phase === 'lobby' ? (
        <Lobby
          room={room}
          code={code}
          host={host}
          uid={uid}
          busy={busy || !connected}
          onStart={() => {
            playTone();
            void action(() => startNext(code));
          }}
        />
      ) : state.phase === 'finished' ? (
        <Finale room={room} uid={uid} host={host} />
      ) : (
        <main className={`round-main ${host ? 'tv-round' : 'phone-round'}`}>
          <div className="round-status">
            <span className="round-number">
              QUESTION <b>{index + 1}</b>
              <span>/ {room.meta?.settings.rounds}</span>
            </span>
            {host ? (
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
          <section
            className={`question-stage ${showingResult ? 'revealed' : ''}`}
          >
            <div className="question-tags">
              <span>{question?.category}</span>
              <span>{question?.difficulty}</span>
              {!showingResult && (
                <span
                  className={`timer ${remaining <= 5 ? 'urgent' : ''}`}
                  aria-label={`${remaining} seconds remaining`}
                >
                  <Clock3 size={20} />
                  {state.phase === 'closing' ? 0 : remaining}
                  <small>s</small>
                </span>
              )}
            </div>
            <h1>{question?.question}</h1>
            {!showingResult && (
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
          </section>
          {showingResult && !host && (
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
                    ? 'You know your Book!'
                    : own
                      ? 'A little wiser for next time.'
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
                    500 correct + {mine.speedBonus} speed + {mine.streakBonus}{' '}
                    streak
                  </small>
                )}
              </div>
            </section>
          )}
          {!host && !showingResult && (locked || pending) && (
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
          {!host && !showingResult && !own && !pending && remaining === 0 && (
            <div className="locked-message" role="status">
              <Clock3 size={26} />
              <div>
                <strong>Time’s up!</strong>
                <p>Let’s see the answer.</p>
              </div>
            </div>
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
                  {correct && (
                    <CheckCircle2 className="answer-check" size={25} />
                  )}{' '}
                  {!host && chosen && !correct && (
                    <span className="your-pick">
                      {pending ? 'SENDING' : 'YOUR PICK'}
                    </span>
                  )}
                </>
              );
              return host ? (
                <div className={css} key={`${index}-${i}`}>
                  {content}
                </div>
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
          {showingResult && result && (
            <section className="verse-reveal">
              <BookOpen size={24} />
              <div>
                <a
                  href={`https://www.biblegateway.com/passage/?search=${encodeURIComponent(result.reference)}&version=KJV`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {result.reference} <ArrowRight size={15} />
                </a>
                <p>{result.explanation}</p>
              </div>
            </section>
          )}
          {host ? (
            <div className="host-round-actions">
              <span>
                {showingResult
                  ? 'A good moment to learn something together.'
                  : state.phase === 'closing'
                    ? 'Adding up the good answers…'
                    : 'Look at the big screen. Answer on your phone.'}
              </span>
              {showingResult ? (
                <button
                  className="primary-button"
                  disabled={busy || !connected}
                  onClick={() => void action(() => startNext(code))}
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
                  onClick={() => void action(reveal)}
                >
                  Reveal answer <ArrowRight size={18} />
                </button>
              )}
            </div>
          ) : (
            showingResult && (
              <p className="muted-note">
                Your host will take you to the next round.
              </p>
            )
          )}
          {showingResult && (
            <Scoreboard room={room} uid={host ? '' : uid} compact />
          )}
        </main>
      )}
      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent className="game-dialog">
          <DialogTitle>Call it a day?</DialogTitle>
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
    </>
  );
}

export default function GameScreens({ route }: { route: string }) {
  const [kind, code] = route.replace(/^#\/?/, '').split('/');
  if ((kind === 'host' || kind === 'play') && /^\d{6}$/.test(code ?? ''))
    return (
      <div className="app-shell">
        <ActiveRoom
          key={`${kind}-${code}`}
          code={code}
          host={kind === 'host'}
        />
      </div>
    );
  return (
    <div className="app-shell">
      <header className="topbar">
        <Brand />
        <span className="quiet-button">
          <Sparkles size={18} /> A good time together
        </span>
      </header>
      {kind === 'host' && !code ? (
        <HostSetup />
      ) : kind === 'join' && /^\d{6}$/.test(code ?? '') ? (
        <JoinSetup code={code} />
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
