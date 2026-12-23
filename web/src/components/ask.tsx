import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button, IconButton, Modal, ModalFooter, Notice, usePresence, type NoticeTone } from './ui';

type Question = { title: string; body?: string; action: string; danger?: boolean; cancel?: string };
type Asked = Question & { answer: (yes: boolean) => void };
type Message = { id: number; tone: NoticeTone; text: string };

let showQuestion: (q: Asked) => void = (q) => q.answer(false);
let showMessage: (m: Message) => void = () => {};
let count = 0;

/** Asks "are you sure?" in the app's own pop-up. Resolves to true only when the person presses the action. */
export const ask = (q: Question) => new Promise<boolean>((answer) => showQuestion({ ...q, answer }));

/** Shows a short message at the top of the screen, for things that have no better place on the page. */
export const tell = (text: string, tone: NoticeTone = 'red') => showMessage({ id: ++count, tone, text });

/** Draws the pop-up and the message. Mounted once, around the whole app. */
export function AskHost() {
  const [q, setQ] = useState<Asked | null>(null);
  const [m, setM] = useState<Message | null>(null);
  const [showing, setShowing] = useState(false);
  useEffect(() => {
    showQuestion = (next) => setQ((old) => { old?.answer(false); return next; });
    showMessage = (next) => { setM(next); setShowing(true); };
    return () => { showQuestion = (x) => x.answer(false); showMessage = () => {}; };
  }, []);
  useEffect(() => {
    if (!showing) return;
    const t = setTimeout(() => setShowing(false), 8000);
    return () => clearTimeout(t);
  }, [showing, m]);
  const note = usePresence(showing);
  const done = (yes: boolean) => { q?.answer(yes); setQ(null); };
  return (
    <>
      <Modal open={!!q} onClose={() => done(false)} title={q?.title ?? ''} wide="sm">
        {q?.body && <p className="text-sm">{q.body}</p>}
        <ModalFooter>
          <Button variant="ghost" autoFocus onClick={() => done(false)}>{q?.cancel ?? 'Cancel'}</Button>
          <Button variant={q?.danger ? 'danger' : 'primary'} onClick={() => done(true)}>{q?.action}</Button>
        </ModalFooter>
      </Modal>
      {note.shown && m && (
        <div className={`pointer-events-none fixed inset-x-0 top-4 z-[70] flex justify-center px-4 ${note.closing ? 'anim-fade-out' : 'anim-fade'}`}>
          <div key={m.id} role="status" className="pointer-events-auto w-full max-w-md rounded-lg bg-surface shadow-lg dark:bg-stone-900">
            <Notice tone={m.tone} actions={<IconButton label="Close" onClick={() => setShowing(false)}><X /></IconButton>}>{m.text}</Notice>
          </div>
        </div>
      )}
    </>
  );
}
