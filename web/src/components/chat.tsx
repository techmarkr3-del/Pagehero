import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Pause, Play, Plus, X } from 'lucide-react';
import type { EmojiClickData } from 'emoji-picker-react';
import { Spinner, Swap } from './ui';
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
    <div role="menu" aria-label="React" className={`absolute bottom-full z-30 mb-1.5 flex items-center gap-0.5 rounded-full border border-stone-200 bg-surface p-1 shadow-lg dark:border-stone-700 dark:bg-stone-800 ${align === 'right' ? 'right-0' : 'left-0'}`}>
      {QUICK_REACTIONS.map((e, i) => (
        <button key={e} role="menuitem" style={{ '--delay': `${i * 25}ms` } as CSSProperties} onClick={() => onPick(current === e ? null : e)} title={current === e ? 'Remove reaction' : `React ${e}`} aria-label={current === e ? 'Remove reaction' : `React ${e}`}
          className={`anim-badge grid h-9 w-9 place-items-center rounded-full text-[22px] leading-none transition-transform duration-150 ease-out hover:scale-125 active:scale-110 ${current === e ? 'bg-stone-200 dark:bg-stone-700' : ''}`}>{e}</button>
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
        className="anim-badge flex h-6 items-center gap-0.5 rounded-full border border-stone-200 bg-surface px-1.5 text-sm leading-none shadow-sm enabled:hover:bg-stone-50 disabled:cursor-default dark:border-stone-700 dark:bg-stone-800">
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
export type VoiceState = 'idle' | 'recording' | 'paused';

type Rec = {
  mr: MediaRecorder; stream: MediaStream; ac: AudioContext; analyser: AnalyserNode; buf: Uint8Array<ArrayBuffer>;
  chunks: Blob[]; levels: number[]; elapsed: number; segStart: number; timer?: ReturnType<typeof setInterval>;
  send: boolean; previewUrl: string | null; token: number; onData?: () => void;
};

/**
 * Records a voice message. While recording it samples the microphone level ten times a second for a live
 * waveform. Pausing makes a preview the person can play and scrub; they can then resume, delete or send.
 * The message is sent as a 16 kHz mono WAV, which Messenger accepts as an audio attachment.
 */
export function useVoiceRecorder(onDone: (file: File) => void, onError: (message: string) => void) {
  const [state, setState] = useState<VoiceState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>([]);
  const [preview, setPreview] = useState<string | null>(null);
  const rec = useRef<Rec | null>(null);
  const done = useRef(onDone); done.current = onDone;
  const fail = useRef(onError); fail.current = onError;

  const clearPreview = (r: Rec) => { if (r.previewUrl) URL.revokeObjectURL(r.previewUrl); r.previewUrl = null; setPreview(null); };

  const tick = (r: Rec) => {
    r.analyser.getByteTimeDomainData(r.buf);
    let sum = 0;
    for (const v of r.buf) { const x = (v - 128) / 128; sum += x * x; }
    // A square root keeps quiet speech visible without loud speech hitting the ceiling.
    r.levels.push(Math.min(1, Math.sqrt(Math.sqrt(sum / r.buf.length)) * 1.6));
    setLevels(r.levels.slice());
    const s = Math.floor((r.elapsed + Date.now() - r.segStart) / 1000);
    setSeconds(s);
    if (s >= MAX_VOICE_SECONDS) finish(true);
  };

  const finish = (send: boolean) => {
    const r = rec.current;
    if (!r) return;
    r.send = send; r.token++;
    clearInterval(r.timer);
    if (r.mr.state !== 'inactive') r.mr.stop();
  };

  const start = async () => {
    if (rec.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { fail.current('This browser can’t record voice messages.'); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { fail.current('Allow the microphone in your browser to record a voice message.'); return; }
    const AC: typeof AudioContext = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    const ac = new AC();
    const analyser = ac.createAnalyser(); analyser.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(analyser);
    const mr = new MediaRecorder(stream);
    const r: Rec = { mr, stream, ac, analyser, buf: new Uint8Array(analyser.fftSize), chunks: [], levels: [], elapsed: 0, segStart: Date.now(), send: false, previewUrl: null, token: 0 };
    rec.current = r;
    mr.ondataavailable = (e) => { if (e.data.size) r.chunks.push(e.data); r.onData?.(); r.onData = undefined; };
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      ac.close().catch(() => {});
      clearPreview(r);
      rec.current = null; setState('idle'); setSeconds(0); setLevels([]);
      if (!r.send || !r.chunks.length) return;
      try { done.current(new File([await toWav(new Blob(r.chunks, { type: mr.mimeType }))], `voice-message-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.wav`, { type: 'audio/wav' })); }
      catch { fail.current('The voice message could not be prepared. Try again.'); }
    };
    mr.start(250);
    r.timer = setInterval(() => tick(r), 100);
    setSeconds(0); setLevels([]); setState('recording');
  };

  /** Pause and build a playable preview of everything recorded so far. */
  const pause = async () => {
    const r = rec.current;
    if (!r || r.mr.state !== 'recording') return;
    clearInterval(r.timer);
    r.elapsed += Date.now() - r.segStart;
    r.mr.pause();
    setState('paused');
    const token = ++r.token;
    await new Promise<void>((res) => { r.onData = res; r.mr.requestData(); });
    try {
      const wav = await toWav(new Blob(r.chunks, { type: r.mr.mimeType }));
      if (token !== r.token || rec.current !== r) return;
      r.previewUrl = URL.createObjectURL(wav); setPreview(r.previewUrl);
    } catch { /* The preview is a nicety: resume and send still work. */ }
  };

  const resume = () => {
    const r = rec.current;
    if (!r || r.mr.state !== 'paused') return;
    r.token++; clearPreview(r);
    r.segStart = Date.now();
    r.mr.resume();
    r.timer = setInterval(() => tick(r), 100);
    setState('recording');
  };

  useEffect(() => () => {
    const r = rec.current;
    if (!r) return;
    r.send = false; clearInterval(r.timer);
    if (r.mr.state !== 'inactive') r.mr.stop();
    r.stream.getTracks().forEach((t) => t.stop());
    if (r.previewUrl) URL.revokeObjectURL(r.previewUrl);
  }, []);

  return { state, recording: state !== 'idle', seconds, levels, preview, start, pause, resume, cancel: () => finish(false), stopAndSend: () => finish(true) };
}

/** Squeeze the recorded levels into a fixed number of bars, keeping each slice's peak. */
function bars(levels: number[], n: number) {
  if (!levels.length) return Array(n).fill(0);
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i * levels.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * levels.length) / n));
    return Math.max(...levels.slice(a, b));
  });
}

const barHeight = (l: number) => `${Math.round(3 + l * 19)}px`;

/** The live waveform while recording: the newest levels scroll in from the right over a dotted line. */
export function LiveWaveform({ levels }: { levels: number[] }) {
  const N = 44;
  const shown = levels.slice(-N);
  const padded = [...Array(Math.max(0, N - shown.length)).fill(-1), ...shown];
  return (
    <div className="flex h-6 min-w-0 flex-1 items-center justify-end gap-[2px] overflow-hidden" aria-hidden>
      {padded.map((l, i) => l < 0
        ? <span key={i} className="h-[2px] w-[2px] shrink-0 rounded-full bg-stone-300 dark:bg-stone-600" />
        : <span key={i} className="w-[2px] shrink-0 rounded-full bg-stone-500 transition-[height] duration-100 dark:bg-stone-400" style={{ height: barHeight(l) }} />)}
    </div>
  );
}

/** Play back a paused recording, with a waveform you can click or drag to seek. */
export function VoicePreview({ url, levels, seconds }: { url: string | null; levels: number[]; seconds: number }) {
  const audio = useRef<HTMLAudioElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const N = 40;
  const peaks = bars(levels, N);
  const duration = () => { const d = audio.current?.duration; return d && Number.isFinite(d) ? d : seconds; };
  const frac = Math.min(1, duration() ? pos / duration() : 0);
  const seek = (clientX: number) => {
    const el = track.current, a = audio.current;
    if (!el || !a) return;
    const box = el.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * duration();
    setPos(a.currentTime);
  };
  const toggle = () => { const a = audio.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); };
  return (
    <>
      {url && <audio ref={audio} src={url} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setPos(0); if (audio.current) audio.current.currentTime = 0; }} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} />}
      <button onClick={toggle} disabled={!url} title={playing ? 'Pause preview' : 'Play preview'} aria-label={playing ? 'Pause preview' : 'Play preview'}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-stone-300 text-stone-700 transition-colors hover:border-brand-500 hover:text-brand-600 disabled:opacity-40 dark:border-stone-600 dark:text-stone-200">
        <Swap id={playing}>{playing ? <Pause className="h-3.5 w-3.5 fill-current" /> : <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />}</Swap>
      </button>
      <div ref={track} role="slider" tabIndex={0} aria-label="Seek in the recording" aria-valuemin={0} aria-valuemax={Math.round(duration())} aria-valuenow={Math.round(pos)}
        onPointerDown={(e) => { if (!url) return; e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons && url) seek(e.clientX); }}
        onKeyDown={(e) => { const a = audio.current; if (!a) return; if (e.key === 'ArrowRight') a.currentTime = Math.min(duration(), a.currentTime + 2); if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 2); setPos(a.currentTime); }}
        className="relative flex h-7 min-w-0 flex-1 cursor-pointer touch-none items-center justify-between outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 rounded">
        {peaks.map((l, i) => <span key={i} className={`w-[2px] shrink-0 rounded-full ${i / N < frac ? 'bg-brand-600 dark:bg-brand-400' : 'bg-stone-300 dark:bg-stone-600'}`} style={{ height: barHeight(l) }} />)}
        <span className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-600 shadow dark:bg-brand-400" style={{ left: `${frac * 100}%` }} />
      </div>
      <span className="w-9 shrink-0 text-right text-sm tabular-nums text-stone-600 dark:text-stone-300">{clock(playing || pos ? Math.floor(pos) : seconds)}</span>
    </>
  );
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
