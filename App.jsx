import { useCallback, useEffect, useState } from 'react';
import Nav from './components/Nav.jsx';
import Library from './components/Library.jsx';
import Reader from './components/Reader.jsx';
import Quiz from './components/Quiz.jsx';
import VideoStudio from './components/VideoStudio.jsx';
import Settings from './components/Settings.jsx';
import Synthesize from './components/Synthesize.jsx';
import { Background, Confetti, Toasts, Splash } from './components/Fx.jsx';
import { listDocs, deleteDoc } from './lib/db.js';

const TOP = ['library', 'settings'];

export default function App() {
  const [view, setView] = useState({ name: 'library' });
  const [docs, setDocs] = useState([]);

  const refresh = useCallback(() => listDocs().then(setDocs).catch(console.error), []);
  useEffect(() => { refresh(); }, [refresh]);

  // Browser / phone back button support
  useEffect(() => {
    history.replaceState({ name: 'library' }, '');
    const onPop = (e) => setView(e.state || { name: 'library' });
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  const go = useCallback((name, docId) => {
    const v = { name, docId };
    history.pushState(v, '');
    setView(v);
    window.scrollTo({ top: 0 });
  }, []);
  const back = () => (history.state?.name && history.state.name !== 'library' ? history.back() : setView({ name: 'library' }));

  const clearLibrary = async () => { for (const d of docs) await deleteDoc(d.id); await refresh(); };

  const doc = docs.find((d) => d.id === view.docId);
  const needsDoc = ['reader', 'quiz', 'video', 'synth'].includes(view.name);

  let screen;
  if (needsDoc && !doc) screen = <div className="page"><div className="spinner" /></div>;
  else if (view.name === 'reader') screen = <Reader key={doc.id} meta={doc} onBack={back} open={go} onChange={refresh} />;
  else if (view.name === 'synth') screen = <Synthesize key={doc.id} meta={doc} onBack={back} open={go} onChange={refresh} />;
  else if (view.name === 'quiz') screen = <Quiz key={doc.id} meta={doc} onBack={back} onChange={refresh} />;
  else if (view.name === 'video') screen = <VideoStudio key={doc.id} meta={doc} onBack={back} />;
  else if (view.name === 'settings') screen = <Settings docs={docs} clearLibrary={clearLibrary} />;
  else screen = <Library docs={docs} refresh={refresh} open={go} />;

  const immersive = view.name === 'reader';

  return (
    <div className={`app ${immersive ? 'immersive' : ''}`}>
      <Background />
      {!immersive && <Nav active={TOP.includes(view.name) ? view.name : 'library'} onNav={(n) => go(n)} />}
      <main key={view.name} className="main view-enter">{screen}</main>
      <Toasts />
      <Confetti />
      <Splash />
    </div>
  );
}
