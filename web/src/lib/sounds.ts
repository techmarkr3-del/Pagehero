/**
 * Alert sounds. The built-in ones are made in the browser, so there are no audio files to download.
 * The choice, and any sound the person uploads, stay in this browser.
 */
export type SoundKind = 'message' | 'notification';

/** One struck note: pitch in Hz, when it starts and how long it rings in seconds. `to` slides the pitch. */
interface Note { hz: number; at: number; ring: number; to?: number; wave?: OscillatorType; level?: number }

export const SOUNDS: { key: string; label: string; notes: Note[] }[] = [
  { key: 'pop', label: 'Pop', notes: [{ hz: 380, to: 880, at: 0, ring: 0.14 }] },
  { key: 'ding', label: 'Ding', notes: [{ hz: 1319, at: 0, ring: 0.7 }, { hz: 2637, at: 0, ring: 0.35, level: 0.25 }] },
  { key: 'chime', label: 'Chime', notes: [{ hz: 784, at: 0, ring: 0.45 }, { hz: 1047, at: 0.13, ring: 0.7 }] },
  { key: 'bell', label: 'Bell', notes: [{ hz: 880, at: 0, ring: 1.2, level: 0.8 }, { hz: 2429, at: 0, ring: 0.7, level: 0.3 }, { hz: 4752, at: 0, ring: 0.3, level: 0.12 }] },
  { key: 'marimba', label: 'Marimba', notes: [{ hz: 523, at: 0, ring: 0.25 }, { hz: 659, at: 0.1, ring: 0.25 }, { hz: 784, at: 0.2, ring: 0.4 }] },
  { key: 'knock', label: 'Knock', notes: [{ hz: 220, to: 130, at: 0, ring: 0.1, wave: 'triangle' }, { hz: 220, to: 130, at: 0.16, ring: 0.12, wave: 'triangle' }] },
];
const NONE = 'none';
const CUSTOM = 'custom';
const DEFAULTS: Record<SoundKind, string> = { message: 'pop', notification: 'chime' };
const STORE: Record<SoundKind, string> = { message: 'messageSound', notification: 'notificationSound' };

export function getSound(kind: SoundKind): string {
  const v = localStorage.getItem(STORE[kind]);
  return v && (v === NONE || (v === CUSTOM && customSound(kind)) || SOUNDS.some((s) => s.key === v)) ? v : DEFAULTS[kind];
}
export function setSound(kind: SoundKind, key: string) { localStorage.setItem(STORE[kind], key); }

/** An uploaded sound, already decoded and cut to length, so it plays without the original file. */
interface Clip { id: string; rate: number; peak: number; channels: Float32Array<ArrayBuffer>[] }
export const MAX_CLIP_SECONDS = 5;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const CUSTOM_STORE: Record<SoundKind, string> = { message: 'messageSoundFile', notification: 'notificationSoundFile' };

/** The name of the uploaded sound, and an id that changes with each upload so other tabs notice a new one. */
export function customSound(kind: SoundKind): { id: string; name: string } | null {
  try { return JSON.parse(localStorage.getItem(CUSTOM_STORE[kind]) ?? 'null'); } catch { return null; }
}

/** Runs one request against the browser database that holds uploaded sounds. */
function clips<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('pagehero-sounds', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('clips');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('clips', mode);
      const req = run(tx.objectStore('clips'));
      tx.oncomplete = () => { db.close(); resolve(req.result); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

const loaded: Partial<Record<SoundKind, Clip>> = {};
async function loadClip(kind: SoundKind) {
  const id = customSound(kind)?.id;
  if (!id) return null;
  if (loaded[kind]?.id === id) return loaded[kind]!;
  const clip = await clips<Clip | undefined>('readonly', (s) => s.get(kind)).catch(() => undefined);
  return clip?.id === id ? (loaded[kind] = clip) : null;
}

/** Saves an audio file as the sound for one kind of alert and selects it. Throws a message to show when the file can't be used. */
export async function uploadSound(kind: SoundKind, file: File) {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('Choose a file under 10 MB.');
  const ac = audio();
  if (!ac) throw new Error('This browser can’t play sounds.');
  let buf: AudioBuffer;
  try { buf = await ac.decodeAudioData(await file.arrayBuffer()); } catch { throw new Error('That file can’t be played. Try an MP3, M4A or WAV file.'); }
  const length = Math.min(buf.length, Math.round(buf.sampleRate * MAX_CLIP_SECONDS));
  const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i).slice(0, length));
  let peak = 0;
  for (const c of channels) for (const v of c) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.001) throw new Error(`The first ${MAX_CLIP_SECONDS} seconds of that file are silent.`);
  const clip: Clip = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, rate: buf.sampleRate, peak, channels };
  try {
    await clips('readwrite', (s) => s.put(clip, kind));
    localStorage.setItem(CUSTOM_STORE[kind], JSON.stringify({ id: clip.id, name: file.name.replace(/\.[^.]+$/, '') || 'My sound' }));
    setSound(kind, CUSTOM);
  } catch { throw new Error('This browser couldn’t save the sound. It may be out of space or in private mode.'); }
  loaded[kind] = clip;
}

export async function removeSound(kind: SoundKind) {
  localStorage.removeItem(CUSTOM_STORE[kind]);
  if (localStorage.getItem(STORE[kind]) === CUSTOM) localStorage.removeItem(STORE[kind]);
  delete loaded[kind];
  await clips('readwrite', (s) => s.delete(kind)).catch(() => {});
}

let ctx: AudioContext | null = null;
function audio() {
  const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
  return (ctx ??= AC ? new AC() : null);
}

/** Browsers keep sound off until the person clicks or types, so switch it on at the first chance. Returns a cleanup. */
export function unlockSounds() {
  const on = () => { const ac = audio(); if (ac && ac.state !== 'running') ac.resume().catch(() => {}); };
  window.addEventListener('pointerup', on);
  window.addEventListener('keydown', on);
  return () => { window.removeEventListener('pointerup', on); window.removeEventListener('keydown', on); };
}

let playing: AudioBufferSourceNode | null = null;
/** Plays an uploaded sound at about the loudness of the built-in ones, fading out where it was cut. */
function playClip(ac: AudioContext, clip: Clip) {
  const buf = ac.createBuffer(clip.channels.length, clip.channels[0].length, clip.rate);
  clip.channels.forEach((c, i) => buf.copyToChannel(c, i));
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  const end = ac.currentTime + buf.duration;
  const level = Math.min(4, 0.4 / clip.peak);
  gain.gain.setValueAtTime(level, ac.currentTime);
  gain.gain.setValueAtTime(level, Math.max(ac.currentTime, end - 0.3));
  gain.gain.linearRampToValueAtTime(0, end);
  src.buffer = buf;
  src.connect(gain).connect(ac.destination);
  playing = src;
  src.start();
}

async function play(ac: AudioContext, kind: SoundKind, key: string) {
  const clip = key === CUSTOM ? await loadClip(kind) : null;
  // Uploads can last a few seconds, so a new sound replaces one still playing.
  playing?.stop();
  playing = null;
  if (clip) return playClip(ac, clip);
  // If the browser cleared the upload, the usual sound still rings.
  const sound = SOUNDS.find((s) => s.key === (key === CUSTOM ? DEFAULTS[kind] : key));
  if (!sound) return;
  const now = ac.currentTime + 0.02;
  for (const n of sound.notes) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const start = now + n.at;
    osc.type = n.wave ?? 'sine';
    osc.frequency.setValueAtTime(n.hz, start);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.ring);
    // A few milliseconds of fade-in avoids a click, then the note dies away.
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.3 * (n.level ?? 1), start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + n.ring);
    osc.connect(gain).connect(ac.destination);
    osc.start(start);
    osc.stop(start + n.ring + 0.02);
  }
}

/** Plays a sound from a click, so the person can hear it before keeping it. */
export async function previewSound(kind: SoundKind, key: string) {
  const ac = audio();
  if (!ac || key === NONE) return;
  if (ac.state !== 'running') await ac.resume();
  await play(ac, kind, key);
}

/** True when a desktop alert should leave the sound to us: ours will play, or the person chose silence. */
export const handlesSound = (kind: SoundKind) => getSound(kind) === NONE || ctx?.state === 'running';

/** Plays the chosen sound for something that just arrived. */
export function ring(kind: SoundKind) {
  const key = getSound(kind);
  const ac = ctx;
  if (key === NONE || ac?.state !== 'running') return;
  // One tab rings when several are open, and a burst of messages rings once a second instead of piling up.
  if (!navigator.locks) return void play(ac, kind, key);
  navigator.locks.request(`pagehero:ring:${kind}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    await play(ac, kind, key);
    await new Promise((r) => setTimeout(r, 1000));
  }).catch(() => {});
}
