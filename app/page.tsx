'use client';

import { useEffect, useState } from 'react';
import GameScreens from '@/components/game-screens';
import { registerGameTools } from '@/lib/webmcp';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  ArrowRight,
  BookOpen,
  Check,
  Monitor,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';

export default function Home() {
  const [help, setHelp] = useState(false);
  const [code, setCode] = useState('');
  const [route, setRoute] = useState('');
  useEffect(registerGameTools, []);
  useEffect(() => {
    const sync = () => setRoute(location.hash);
    sync();
    addEventListener('hashchange', sync);
    return () => removeEventListener('hashchange', sync);
  }, []);
  if (route && route !== '#') return <GameScreens route={route} />;
  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-icon">
            <BookOpen size={24} />
          </span>
          bible<span className="brand-party">party</span>
          <span className="brand-dot">✦</span>
        </a>
        <button className="quiet-button" onClick={() => setHelp(!help)}>
          How to play <span className="help-circle">?</span>
        </button>
      </header>
      <main className="home-main">
        <div className="intro">
          <span className="eyebrow">
            <span className="live-dot" /> THE EVERYONE’S-INVITED BIBLE GAME
          </span>
          <h1>
            A little faith.
            <br />A lot of <span>friendly competition.</span>
          </h1>
          <p>Gather your people. Grab your phones. Let the good rounds roll.</p>
        </div>
        <div className="start-grid">
          <section className="host-card">
            <div className="card-heading">
              <span className="tile-icon">
                <Monitor size={27} />
              </span>
              <span className="small-tag">THE BIG SCREEN</span>
            </div>
            <h2>Bring everyone together.</h2>
            <p>Put this screen on the TV and host your own Bible quiz.</p>
            <div className="setup-preview">
              <span>
                <BookOpen size={20} /> A little of everything
              </span>
              <span>
                10 questions <span className="dot-divider">·</span> 20 sec each
              </span>
            </div>
            <button
              className="primary-button"
              onClick={() => (location.hash = 'host')}
            >
              Host a game <ArrowRight size={21} />
            </button>
            <div className="card-foot">
              <Users size={16} /> Made for families, friends & church groups
            </div>
          </section>
          <section className="join-card">
            <div className="card-heading">
              <span className="tile-icon">
                <Smartphone size={27} />
              </span>
              <span className="small-tag">YOUR PHONE. YOUR GAME.</span>
            </div>
            <h2>Got a game code?</h2>
            <p>Your seat at the table is one code away.</p>
            <label htmlFor="room-code">ENTER THE 6-DIGIT CODE</label>
            <input
              id="room-code"
              className="code-input"
              placeholder="000 000"
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
            />
            <button
              className="dark-button"
              disabled={code.length !== 6}
              onClick={() => (location.hash = `join/${code}`)}
            >
              Join the fun <ArrowRight size={21} />
            </button>
            <div className="card-foot">
              <Check size={16} /> No downloads. No sign-ups. Just play.
            </div>
          </section>
        </div>
        <div className="play-ribbon">
          <span>
            <span className="ribbon-icon">
              <Smartphone size={22} />
            </span>
            One phone per player
          </span>
          <span>
            <span className="ribbon-icon">
              <Sparkles size={22} />
            </span>
            Quick questions. Big moments.
          </span>
          <span>
            <span className="ribbon-icon">
              <Trophy size={22} />
            </span>
            A little glory up for grabs
          </span>
        </div>
      </main>
      <footer className="site-footer">
        <span>GOOD TIMES. GREAT STORIES. ONE GOOD BOOK.</span>
        <span>
          Made to play together <span className="footer-star">✦</span>
        </span>
      </footer>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="game-dialog help-dialog">
          <span className="eyebrow">A LITTLE HEALTHY COMPETITION</span>
          <DialogTitle>Three steps to game time.</DialogTitle>
          {[
            'Host opens a room on the TV.',
            'Players join with the room code on their phones.',
            'Answer quickly, build a streak, and climb the leaderboard.',
          ].map((step, i) => (
            <p className="help-step" key={step}>
              <b>{i + 1}</b>
              {step}
            </p>
          ))}
          <p className="muted-note">
            500 points per correct answer, up to 500 for speed, and up to 500
            extra for a streak. Every reveal includes a Bible reference.
          </p>
          <button className="primary-button" onClick={() => setHelp(false)}>
            Let’s play <ArrowRight size={20} />
          </button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
