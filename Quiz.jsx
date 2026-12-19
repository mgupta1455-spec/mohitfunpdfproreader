import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { getFile, updateMeta } from '../lib/db.js';
import { openPdf } from '../lib/pdf.js';
import { getDocText } from '../lib/doctext.js';
import { compute } from '../lib/compute.js';
import { generateQA, toMarkdown } from '../lib/qa.js';
import { useApp, confetti } from '../lib/settings.jsx';
import { sfx } from '../lib/sound.js';

const TIME = 20;
const TIPS = ['Answer fast for bonus points', 'Combos of 3+ give extra points', '50/50 removes two wrong answers', 'Flashcards are great for revision', 'Export your Q&A to study offline'];
const shuffle = (a) => [...a].sort(() => Math.random() - 0.5);

export default function Quiz({ meta, onBack, onChange }) {
  const g = useApp();
  const limit = g.settings.quizCount;
  const [phase, setPhase] = useState('loading');
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState('Opening your PDF…');
  const [tip, setTip] = useState(0);
  const [source, setSource] = useState('offline');
  const [bank, setBank] = useState([]);
  const [qs, setQs] = useState([]);
  const [error, setError] = useState('');

  // play state
  const [idx, setIdx] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [picked, setPicked] = useState(null);
  const [removed, setRemoved] = useState([]);
  const [time, setTime] = useState(TIME);
  const [correct, setCorrect] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [gain, setGain] = useState(null);
  const [result, setResult] = useState(null);
  // flashcards
  const [card, setCard] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const lastTick = useRef(TIME);

  useEffect(() => {
    let alive = true, pdf;
    const token = { cancelled: false };
    const tipT = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 2200);
    (async () => {
      try {
        pdf = await openPdf(await getFile(meta.id));
        const pages = await getDocText(meta.id, pdf, ({ done, total, eta }) => {
          if (!alive) return;
          setProgress((done / total) * 0.85);
          setStage(`Reading page ${done.toLocaleString()} of ${total.toLocaleString()}${eta > 3 ? ` · ~${eta}s left` : ''}`);
        }, token);
        if (!alive) return;
        setStage('Writing questions…');
        setProgress(0.9);
        const res = await generateQA(pages, limit, (p, c) => compute('generateOffline', p, c));
        if (!alive) return;
        setProgress(1);
        if (res.questions.length < 3) {
          setError('This PDF doesn’t have enough selectable text to build questions. Scanned PDFs (images of text) aren’t supported yet.');
          setPhase('error');
        } else {
          setSource(res.source); setBank(res.questions); setQs(res.questions);
          setTimeout(() => alive && setPhase('menu'), 350);
        }
      } catch (e) { if (!alive) return; console.error(e); setError('Could not read this PDF.'); setPhase('error'); }
    })();
    return () => { alive = false; token.cancelled = true; clearInterval(tipT); pdf?.destroy(); };
  }, [meta.id, limit]);

  // Countdown
  useEffect(() => {
    if (phase !== 'play' || picked !== null) return;
    const start = Date.now() - (TIME - time) * 1000;
    const t = setInterval(() => {
      const left = Math.max(0, TIME - (Date.now() - start) / 1000);
      setTime(left);
      if (left <= 5 && Math.ceil(left) !== lastTick.current) { lastTick.current = Math.ceil(left); sfx.tick(); }
      if (left <= 0) { clearInterval(t); answer(-1); }
    }, 100);
    return () => clearInterval(t);
  }, [phase, picked, idx]); // eslint-disable-line react-hooks/exhaustive-deps

  function startGame() {
    sfx.whoosh();
    setQs(shuffle(bank).map((q) => q));
    setIdx(0); setHearts(3); setScore(0); setCombo(0); setPicked(null); setRemoved([]); setTime(TIME);
    setCorrect(0); setBestCombo(0); setResult(null); lastTick.current = TIME;
    setPhase('play');
  }

  function answer(i) {
    if (picked !== null) return;
    const q = qs[idx];
    setPicked(i);
    if (i === q.answer) {
      const c = combo + 1;
      const pts = 100 + c * 20 + Math.round(time * 5);
      setCombo(c); setBestCombo((b) => Math.max(b, c)); setScore((s) => s + pts); setCorrect((n) => n + 1);
      setGain({ pts, key: Date.now() });
      c >= 3 ? sfx.combo(c) : sfx.correct();
      if (c === 5 || c === 10) confetti({ count: 60 });
    } else {
      setCombo(0); setHearts((h) => h - 1); setGain(null);
      sfx.wrong(); navigator.vibrate?.(120);
    }
  }

  function next() {
    sfx.click();
    const over = hearts <= 0 || idx >= qs.length - 1;
    if (over) return finish();
    setIdx(idx + 1); setPicked(null); setRemoved([]); setTime(TIME); setGain(null); lastTick.current = TIME;
  }

  function finish() {
    const answered = Math.min(idx + 1, qs.length);
    const acc = correct / qs.length;
    const stars = acc >= 0.9 ? 3 : acc >= 0.7 ? 2 : acc >= 0.4 ? 1 : 0;
    const perfect = correct === qs.length;
    sfx.success();
    const pct = Math.round(acc * 100);
    if (pct > (meta.best || 0)) { updateMeta({ ...meta, best: pct }).then(onChange); }
    setResult({ answered, stars, pct, perfect, out: hearts <= 0, newBest: pct > (meta.best || 0) });
    setPhase('result');
    if (stars === 3) setTimeout(() => confetti({ count: 200 }), 300);
  }

  function hint() {
    const q = qs[idx];
    if (picked !== null || q.options.length < 4 || removed.length) return;
    const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answer);
    setRemoved(shuffle(wrong).slice(0, 2));
    sfx.pop();
  }

  function exportMd() {
    const blob = new Blob([toMarkdown(meta.name, bank)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${meta.name} - Q&A.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    sfx.coin();
  }

  const Top = ({ title }) => (
    <header className="sub-top">
      <button className="icon-btn" onClick={onBack} aria-label="Back"><Icon name="left" size={22} /></button>
      <div className="grow ellipsis"><b>{title}</b><div className="muted tiny ellipsis">{meta.name}</div></div>
    </header>
  );

  if (phase === 'loading') return (
    <div className="page quiz">
      <Top title="Building your Q&A" />
      <div className="loading card glass center">
        <div className="orbit"><span /><span /><span /><Icon name="brain" size={34} /></div>
        <h3>{stage}</h3>
        <div className="bar big"><i style={{ width: `${progress * 100}%` }} /></div>
        <p key={tip} className="muted small fade-in">Tip: {TIPS[tip]}</p>
      </div>
    </div>
  );

  if (phase === 'error') return (
    <div className="page quiz"><Top title="Q&A" /><div className="empty card"><p>{error}</p><button className="btn" onClick={onBack}>Go back</button></div></div>
  );

  if (phase === 'menu') return (
    <div className="page quiz">
      <Top title="Q&A ready" />
      <div className="menu-head card glass pop-in">
        <span className={`pill ${source === 'ai' ? 'pill-ai' : ''}`}>{source === 'ai' ? '✨ AI generated' : '⚡ Offline generator'}</span>
        <h2 className="display">{bank.length} questions from your PDF</h2>
        <div className="row gap wrap small">
          <span className="muted">Questions per quiz:</span>
          <div className="seg mini">{[5, 10, 20].map((n) => (
            <button key={n} className={limit === n ? 'on' : ''} onClick={() => { if (n === limit) return; sfx.click(); g.update({ quizCount: n }); setPhase('loading'); }}>{n}</button>
          ))}</div>
        </div>
      </div>
      <div className="modes">
        <button className="mode card" onClick={startGame}>
          <div className="mode-ic a1"><Icon name="play" size={26} /></div>
          <b>Quiz game</b><span className="muted small">3 lives, 20s timer, combos & XP</span>
        </button>
        <button className="mode card" onClick={() => { sfx.whoosh(); setCard(0); setFlipped(false); setPhase('cards'); }}>
          <div className="mode-ic a2"><Icon name="cards" size={26} /></div>
          <b>Flashcards</b><span className="muted small">Flip through every Q&A</span>
        </button>
        <button className="mode card" onClick={exportMd}>
          <div className="mode-ic a3"><Icon name="download" size={26} /></div>
          <b>Export Q&A</b><span className="muted small">Download as Markdown</span>
        </button>
      </div>
    </div>
  );

  if (phase === 'cards') {
    const q = bank[card];
    return (
      <div className="page quiz">
        <Top title={`Flashcard ${card + 1} / ${bank.length}`} />
        <div className="flash-wrap">
          <button className={`flash ${flipped ? 'flipped' : ''}`} onClick={() => { sfx.flip(); setFlipped((f) => !f); }}>
            <div className="flash-face front card glass"><span className="tiny muted">QUESTION</span><p>{q.q}</p><span className="tiny muted">Tap to reveal</span></div>
            <div className="flash-face back card glass"><span className="tiny muted">ANSWER</span><p className="answer">{q.options[q.answer]}</p>{q.explanation && <p className="muted small">{q.explanation}</p>}{q.page && <span className="tiny muted">Page {q.page}</span>}</div>
          </button>
        </div>
        <div className="row center gap">
          <button className="btn" disabled={card === 0} onClick={() => { setCard(card - 1); setFlipped(false); sfx.click(); }}><Icon name="left" />Prev</button>
          <button className="btn primary" onClick={() => { if (card < bank.length - 1) { setCard(card + 1); setFlipped(false); sfx.click(); } else setPhase('menu'); }}>
            {card < bank.length - 1 ? <>Next<Icon name="right" /></> : 'Done'}
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'result') return (
    <div className="page quiz">
      <Top title="Results" />
      <div className="result card glass pop-in center">
        <div className="stars">{[0, 1, 2].map((i) => (
          <span key={i} className={`star ${i < result.stars ? 'on' : ''}`} style={{ animationDelay: `${300 + i * 250}ms` }}>★</span>
        ))}</div>
        {result.newBest && <span className="pill pill-ai">New best score!</span>}
        <h2 className="display">{result.perfect ? 'Flawless!' : result.out ? 'Out of lives' : result.stars >= 2 ? 'Great job!' : 'Keep practising'}</h2>
        <div className="result-stats">
          <div><b>{score}</b><span>points</span></div>
          <div><b>{result.pct}%</b><span>accuracy</span></div>
          <div><b>{correct}/{qs.length}</b><span>correct</span></div>
          <div><b>x{bestCombo}</b><span>best combo</span></div>
        </div>
        <div className="row center gap wrap">
          <button className="btn primary" onClick={startGame}><Icon name="refresh" />Play again</button>
          <button className="btn" onClick={() => { setCard(0); setFlipped(false); setPhase('cards'); }}><Icon name="cards" />Review cards</button>
          <button className="btn ghost" onClick={onBack}>Back</button>
        </div>
      </div>
    </div>
  );

  // play
  const q = qs[idx];
  const isRight = picked !== null && picked === q.answer;
  return (
    <div className="page quiz play">
      <header className="play-top">
        <button className="icon-btn" onClick={() => setPhase('menu')} aria-label="Quit"><Icon name="x" size={22} /></button>
        <div className="hearts">{[0, 1, 2].map((i) => <Icon key={i} name="heart" size={22} fill={i < hearts ? 'currentColor' : 'none'} className={i < hearts ? 'heart on' : 'heart'} />)}</div>
        <div className="grow" />
        {combo >= 2 && <span key={combo} className="combo">🔥 x{combo}</span>}
        <span className="score">{score}</span>
      </header>
      <div className="qbar"><i style={{ width: `${(idx / qs.length) * 100}%` }} /></div>

      <div key={idx} className="qcard card glass slide-up">
        <div className="q-meta">
          <span className="tiny muted">Question {idx + 1} of {qs.length}{q.page ? ` · page ${q.page}` : ''}</span>
          <div className={`timer ${time <= 5 ? 'low' : ''}`}><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" className="t-fg" style={{ strokeDashoffset: 94.2 * (1 - time / TIME) }} /></svg><span>{Math.ceil(time)}</span></div>
        </div>
        <h3 className="q-text">{q.q}</h3>
        <div className={`options ${q.options.length === 2 ? 'two' : ''}`}>
          {q.options.map((o, i) => {
            const state = picked === null ? '' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'dim';
            return (
              <button key={i} className={`opt ${state} ${removed.includes(i) ? 'gone' : ''}`} disabled={picked !== null || removed.includes(i)}
                onClick={() => answer(i)} style={{ animationDelay: `${i * 70}ms` }}>
                <span className="opt-k">{String.fromCharCode(65 + i)}</span><span>{o}</span>
                {state === 'right' && <Icon name="check" className="opt-ic" />}
                {state === 'wrong' && <Icon name="x" className="opt-ic" />}
              </button>
            );
          })}
        </div>
        {gain && isRight && <div key={gain.key} className="gain">+{gain.pts} pts</div>}
        {picked !== null && (
          <div className={`feedback ${isRight ? 'good' : 'bad'} slide-up`}>
            <b>{isRight ? 'Correct!' : picked === -1 ? 'Time’s up!' : 'Not quite.'}</b>
            {q.explanation && <p className="small">{q.explanation}</p>}
          </div>
        )}
      </div>

      <div className="play-actions">
        <button className="btn" onClick={hint} disabled={picked !== null || q.options.length < 4 || removed.length > 0}>
          <Icon name="bulb" />50 / 50
        </button>
        {picked !== null && <button className="btn primary pop-in" onClick={next}>{hearts <= 0 || idx >= qs.length - 1 ? 'See results' : 'Next'}<Icon name="right" /></button>}
      </div>
    </div>
  );
}
