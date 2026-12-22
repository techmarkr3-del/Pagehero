/** Alert sounds, made in the browser so there are no audio files to download. The choice is remembered per browser. */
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
const DEFAULTS: Record<SoundKind, string> = { message: 'pop', notification: 'chime' };
const STORE: Record<SoundKind, string> = { message: 'messageSound', notification: 'notificationSound' };

export function getSound(kind: SoundKind): string {
  const v = localStorage.getItem(STORE[kind]);
  return v && (v === NONE || SOUNDS.some((s) => s.key === v)) ? v : DEFAULTS[kind];
}
export function setSound(kind: SoundKind, key: string) { localStorage.setItem(STORE[kind], key); }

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

function play(ac: AudioContext, key: string) {
  const sound = SOUNDS.find((s) => s.key === key);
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
export async function previewSound(key: string) {
  const ac = audio();
  if (!ac || key === NONE) return;
  if (ac.state !== 'running') await ac.resume();
  play(ac, key);
}

/** True when a desktop alert should leave the sound to us: ours will play, or the person chose silence. */
export const handlesSound = (kind: SoundKind) => getSound(kind) === NONE || ctx?.state === 'running';

/** Plays the chosen sound for something that just arrived. */
export function ring(kind: SoundKind) {
  const key = getSound(kind);
  const ac = ctx;
  if (key === NONE || ac?.state !== 'running') return;
  // One tab rings when several are open, and a burst of messages rings once a second instead of piling up.
  if (!navigator.locks) return play(ac, key);
  navigator.locks.request(`pagehero:ring:${kind}`, { ifAvailable: true }, async (lock) => {
    if (!lock) return;
    play(ac, key);
    await new Promise((r) => setTimeout(r, 1000));
  }).catch(() => {});
}
