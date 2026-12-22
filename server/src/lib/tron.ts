import crypto from 'node:crypto';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha = (b: Buffer) => crypto.createHash('sha256').update(b).digest();

/** A TRON address: base58 of 0x41, 20 bytes and a 4-byte checksum. The checksum catches typos. */
export function isTronAddress(s: string): boolean {
  if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(s)) return false;
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(ALPHABET.indexOf(c));
  const hex = n.toString(16).padStart(50, '0');
  if (hex.length !== 50) return false;
  const raw = Buffer.from(hex, 'hex');
  return raw[0] === 0x41 && sha(sha(raw.subarray(0, 21))).subarray(0, 4).equals(raw.subarray(21));
}
