import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus, X } from 'lucide-react';
import type { EmojiClickData } from 'emoji-picker-react';
import { Spinner } from './ui';
export { useDismiss } from './ui';

/** The full emoji set (every category, skin tones, search) loads only when someone opens a picker. */
const Picker = lazy(() => import('emoji-picker-react'));

/** Messenger's quick reactions. */
export const QUICK_REACTIONS = ['❤️', '😆', '😮', '😢', '😠', '👍'];

const isDark = () => document.documentElement.classList.contains('dark');

export function EmojiPicker({ onPick, height = 400, width = 340 }: { onPick: (emoji: string) => void; height?: number; width?: number | string }) {
  return (
    <Suspense fallback={<div style={{ height, width }} className="grid place-items-center"><Spinner /></div>}>
      <Picker onEmojiClick={(e: EmojiClickData) => onPick(e.emoji)} emojiStyle={'native' as any} colorScheme={isDark() ? 'dark' as any : 'light' as any}
        height={height} width={width} lazyLoadEmojis previewConfig={{ showPreview: false }} searchPlaceholder="Search emoji" autoFocusSearch={false} />
    </Suspense>
  );
}

/** Messenger's reaction bar: six quick reactions and a plus for every other emoji. Picking the current reaction removes it. */
export function ReactionBar({ current, onPick, onMore, align }: { current?: string | null; onPick: (emoji: string | null) => void; onMore: () => void; align: 'left' | 'right' }) {
  return (
    <div role="menu" aria-label="React" className={`absolute bottom-full z-30 mb-1.5 flex items-center gap-0.5 rounded-full border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-800 ${align === 'right' ? 'right-0' : 'left-0'}`}>
      {QUICK_REACTIONS.map((e) => (
        <button key={e} role="menuitem" onClick={() => onPick(current === e ? null : e)} title={current === e ? 'Remove reaction' : `React ${e}`} aria-label={current === e ? 'Remove reaction' : `React ${e}`}
          className={`grid h-9 w-9 place-items-center rounded-full text-[22px] leading-none transition-transform hover:scale-125 ${current === e ? 'bg-stone-200 dark:bg-stone-700' : ''}`}>{e}</button>
      ))}
      <button role="menuitem" onClick={onMore} title="More emoji" aria-label="More emoji" className="grid h-9 w-9 place-items-center rounded-full bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-700 dark:text-stone-200 dark:hover:bg-stone-600"><Plus className="h-4 w-4" /></button>
    </div>
  );
}

/** The reactions under a bubble. Pressing your own reaction removes it. */
export function ReactionBadges({ customer, page, customerName, align, onRemoveMine }: { customer?: string | null; page?: string | null; customerName: string; align: 'left' | 'right'; onRemoveMine?: () => void }) {
  if (!customer && !page) return null;
  const same = customer && page && customer === page;
  const title = [customer && `${customerName} reacted ${customer}`, page && `Your Page reacted ${page}`].filter(Boolean).join('\n');
  return (
    <div className={`relative z-10 -mt-2.5 flex ${align === 'right' ? 'justify-end pr-2' : 'pl-2'}`}>
      <button key={`${customer ?? ''}|${page ?? ''}`} type="button" onClick={page ? onRemoveMine : undefined} disabled={!page || !onRemoveMine} title={page && onRemoveMine ? `${title}\nPress to remove yours` : title}
        className="anim-badge flex h-6 items-center gap-0.5 rounded-full border border-stone-200 bg-white px-1.5 text-sm leading-none shadow-sm enabled:hover:bg-stone-50 disabled:cursor-default dark:border-stone-700 dark:bg-stone-800">
        {same ? <>{customer}<span className="ml-0.5 text-[11px] text-stone-500">2</span></> : <>{customer && <span>{customer}</span>}{page && <span>{page}</span>}</>}
      </button>
    </div>
  );
}

/** A message that is only one to three emoji shows big and without a bubble, as in Messenger. */
export function isEmojiOnly(text?: string | null) {
  if (!text) return false;
  const t = text.trim();
  if (!t || t.length > 24) return false;
  if (!/^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\uFE0F|\u200D|\s)+$/u.test(t)) return false;
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? [...new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }).segment(t.replace(/\s/g, ''))].length : 1;
  return seg >= 1 && seg <= 3 && /\p{Extended_Pictographic}/u.test(t);
}

/** "Replying to …" strip above the composer. */
export function ReplyingTo({ who, body, onCancel }: { who: string; body: ReactNode; onCancel: () => void }) {
  return (
    <div className="anim-drop mb-2 flex items-start gap-2 rounded-xl border-l-4 border-brand-500 bg-stone-100 px-3 py-2 text-sm dark:bg-stone-800">
      <div className="min-w-0 flex-1"><p className="text-xs font-semibold">Replying to {who}</p><p className="muted truncate">{body}</p></div>
      <button onClick={onCancel} title="Cancel reply" aria-label="Cancel reply" className="rounded-full p-1 text-stone-500 hover:bg-stone-200 dark:hover:bg-stone-700"><X className="h-4 w-4" /></button>
    </div>
  );
}

/** Longest voice message, as in Messenger's short voice clips. */
export const MAX_VOICE_SECONDS = 5 * 60;

/**
 * Records a voice message with the microphone. Browsers record WebM or MP4 audio, which Messenger may not accept,
 * so the clip is turned into a small mono WAV (16 kHz) before it is sent: about 1.9 MB a minute.
 */
export function useVoiceRecorder(onDone: (file: File) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; send: boolean; timer: ReturnType<typeof setInterval>; started: number } | null>(null);
  const done = useRef(onDone); done.current = onDone;
  const fail = useRef(onError); fail.current = onError;

  const finish = (send: boolean) => {
    const r = rec.current;
    if (!r) return;
    r.send = send;
    clearInterval(r.timer);
    if (r.mr.state !== 'inactive') r.mr.stop();
  };

  const start = async () => {
    if (rec.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { fail.current('This browser can’t record voice messages.'); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { fail.current('Allow the microphone in your browser to record a voice message.'); return; }
    const mr = new MediaRecorder(stream);
    const r = { mr, stream, chunks: [] as Blob[], send: false, started: Date.now(), timer: setInterval(() => {
      const s = Math.floor((Date.now() - r.started) / 1000);
      setSeconds(s);
      if (s >= MAX_VOICE_SECONDS) finish(true);
    }, 250) };
    rec.current = r;
    mr.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null; setRecording(false); setSeconds(0);
      if (!r.send || !r.chunks.length) return;
      try {
        const wav = await toWav(new Blob(r.chunks, { type: mr.mimeType }));
        done.current(new File([wav], `voice-message-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.wav`, { type: 'audio/wav' }));
      } catch { fail.current('The voice message could not be prepared. Try again.'); }
    };
    mr.start(250);
    setSeconds(0); setRecording(true);
  };

  useEffect(() => () => { const r = rec.current; if (r) { r.send = false; clearInterval(r.timer); if (r.mr.state !== 'inactive') r.mr.stop(); r.stream.getTracks().forEach((t) => t.stop()); } }, []);
  return { recording, seconds, start, cancel: () => finish(false), stopAndSend: () => finish(true) };
}

/** Decode any recorded audio, mix it to mono at 16 kHz and write a 16-bit PCM WAV file. */
async function toWav(blob: Blob): Promise<Blob> {
  const AC: typeof AudioContext = (window as any).AudioContext ?? (window as any).webkitAudioContext;
  const ctx = new AC();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = off.createBufferSource();
  src.buffer = decoded; src.connect(off.destination); src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
