import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';
import { hmacSign, randomToken, safeEqual } from './crypto.js';

/**
 * Private object storage. Local driver writes outside the web root; an S3/R2 driver
 * can implement the same interface. Files are only reachable via short-lived signed URLs.
 */
export interface Storage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
}

class LocalStorage implements Storage {
  constructor(private root: string) {}
  private p(key: string) {
    const full = path.resolve(this.root, key);
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error('bad key');
    return full;
  }
  async put(key: string, data: Buffer) {
    await fs.mkdir(path.dirname(this.p(key)), { recursive: true });
    await fs.writeFile(this.p(key), data);
  }
  async get(key: string) { return fs.readFile(this.p(key)); }
}

export const storage: Storage = new LocalStorage(config.storage.localDir);

export const newObjectKey = (prefix: string, ext: string) => `${prefix}/${new Date().toISOString().slice(0, 10)}/${randomToken(16)}${ext}`;

export function signedUrl(key: string, ttlSeconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = hmacSign(`${key}:${exp}`);
  return `/api/files?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
}

export function verifySignedUrl(key: string, exp: string, sig: string) {
  if (!key || !exp || !sig) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return safeEqual(hmacSign(`${key}:${exp}`), sig);
}

/** Magic-byte sniffing — never trust the client-declared mime type. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  if (['GIF87a', 'GIF89a'].includes(buf.subarray(0, 6).toString())) return 'image/gif';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WAVE') return 'audio/wav';
  // ISO media: "ftyp" at byte 4, then the brand. QuickTime files say "qt  "; everything else in this family is played as MP4.
  if (buf.subarray(4, 8).toString() === 'ftyp') {
    const brand = buf.subarray(8, 12).toString();
    if (brand === 'qt  ') return 'video/quicktime';
    if (/^(isom|iso[2-9]|mp4[12]|avc1|M4V |mmp4|dash|3gp[4-6])$/.test(brand)) return 'video/mp4';
  }
  return null;
}
