'use client';

import { lazy, Suspense, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ShowSettings, EffectsToggle } from '@/components/show-settings';
import GameScreens, { Brand } from '@/components/game-screens';
import { StudioStage } from '@/components/studio-stage';
import { registerGameTools } from '@/lib/webmcp';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  ArrowRight,
  Check,
  Monitor,
  Smartphone,
  Trophy,
  Zap,
} from 'lucide-react';

const QuestionManager = lazy(() => import('@/components/question-manager'));

function HomeContent() {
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
  return (
    <>
      {route === '#questions' ? (
        <Suspense
          fallback={
            <div className="manager-loading-page">
              Opening question manager…
            </div>
          }
        >
          <QuestionManager />
        </Suspense>
      ) : route && route !== '#' ? (
        <GameScreens route={route} />
      ) : (
        <div className="app-shell home-show">
          <StudioStage />
          <header className="topbar">
            <Brand />
            <span className="broadcast-label">
              <i /> THE LIVE BIBLE QUIZ
            </span>
            <div className="home-toolbar">
              <EffectsToggle />
              <button className="quiet-button" onClick={() => setHelp(true)}>
                How to play <span className="help-circle">?</span>
              </button>
            </div>
          </header>
          <main className="home-main">
            <motion.div
              className="show-title"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55 }}
            >
              <span className="eyebrow">
                <span className="live-dot" /> YOUR PEOPLE. YOUR GAME SHOW.
              </span>
              <h1>
                <span>BIBLE</span> PARTY
                <span className="title-star" aria-hidden="true">
                  ✦
                </span>
              </h1>
              <p>The stage is yours.</p>
            </motion.div>
            <div className="start-grid">
              <motion.section
                className="host-card"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
              >
                <div className="card-heading">
                  <span className="tile-icon">
                    <Monitor size={25} />
                  </span>
                  <span className="small-tag">ON THIS COMPUTER</span>
                  <span className="card-number">01</span>
                </div>
                <h2>Run the show.</h2>
                <p>Run the game here, then open the big screen.</p>
                <button
                  className="primary-button full"
                  onClick={() => (location.hash = 'host')}
                >
                  Host a game <ArrowRight size={20} />
                </button>
                <div className="card-foot">
                  <Trophy size={15} /> Bible trivia · Speed bonuses · Winning
                  streaks
                </div>
              </motion.section>
              <motion.form
                className="join-card"
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.2 }}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (code.length === 6) location.hash = `join/${code}`;
                }}
              >
                <div className="card-heading">
                  <span className="tile-icon">
                    <Smartphone size={25} />
                  </span>
                  <span className="small-tag">ON YOUR PHONE</span>
                  <span className="card-number">02</span>
                </div>
                <h2>Take your place.</h2>
                <label htmlFor="room-code">
                  Enter the 6-digit code on the big screen
                </label>
                <div className="join-input-row">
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
                  />
                  <button className="dark-button" disabled={code.length !== 6}>
                    Join <ArrowRight size={20} />
                  </button>
                </div>
                <div className="card-foot">
                  <Check size={15} /> No downloads. No sign-ups.
                </div>
              </motion.form>
            </div>
            <div className="show-how">
              <span>
                <Monitor size={16} /> One big screen
              </span>
              <i />
              <span>
                <Smartphone size={16} /> A phone for each player
              </span>
              <i />
              <span>
                <Zap size={16} /> Every second counts
              </span>
            </div>
          </main>
          <footer className="site-footer">
            <span>BIBLE PARTY</span>
            <span>Gather your people. Let’s play.</span>
            <a href="#questions">Question manager ↗</a>
          </footer>
          <Dialog open={help} onOpenChange={setHelp}>
            <DialogContent className="game-dialog help-dialog">
              <span className="eyebrow">BEFORE THE LIGHTS GO UP</span>
              <DialogTitle>Three steps to showtime.</DialogTitle>
              <DialogDescription>
                The host runs the show on this computer and opens the big screen
                from there.
              </DialogDescription>
              {[
                'Host opens a room on this computer, then opens the big screen.',
                'Players scan the QR code or enter the room code on their phones.',
                'Tap an answer, build a streak, and race to the top.',
              ].map((step, i) => (
                <p className="help-step" key={step}>
                  <b>{i + 1}</b>
                  {step}
                </p>
              ))}
              <p className="muted-note">
                Earn 500 points for a correct answer, up to 500 for speed, and
                up to 500 extra for a streak. Each answer comes with a Bible
                reference.
              </p>
              <button
                className="primary-button full"
                onClick={() => setHelp(false)}
              >
                Ready to play <ArrowRight size={20} />
              </button>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </>
  );
}
export default function Home() {
  return (
    <ShowSettings>
      <HomeContent />
    </ShowSettings>
  );
}
