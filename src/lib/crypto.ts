import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(pbkdf2);

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export const hmac = (key: string, text: string) => createHmac('sha256', key).update(text, 'utf8').digest();

/** Compares without leaking, through timing, how much matched. */
export function sameSecret(a: string | Buffer, b: string | Buffer): boolean {
  const x = Buffer.from(a as string), y = Buffer.from(b as string);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Random bytes as URL-safe text. */
export const randomToken = (bytes: number) => randomBytes(bytes).toString('base64url');

/** `length` random characters from an alphabet. */
export function randomCode(alphabet: string, length: number): string {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');
}

// ---- passwords: "pbkdf2$<iterations>$<salt>$<hash>" ----

const ITERATIONS = 180_000;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, ITERATIONS, 32, 'sha256');
  return ['pbkdf2', ITERATIONS, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, rounds, salt, hash, extra] = stored.split('$');
  const iterations = Number(rounds);
  if (scheme !== 'pbkdf2' || !salt || !hash || extra !== undefined
    || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 1_000_000) return false;
  const actual = await derive(password, Buffer.from(salt, 'base64url'), iterations, 32, 'sha256');
  return sameSecret(actual, Buffer.from(hash, 'base64url'));
}

/** Encrypts access codes (AES-256-GCM) only so that reminder emails can rebuild a private link later. */
export class LinkVault {
  private readonly key: Buffer | null;

  constructor(secret: string | null) {
    this.key = secret && secret.length >= 32 ? createHash('sha256').update(secret, 'utf8').digest() : null;
  }

  get configured(): boolean { return this.key !== null; }

  /** "v1." + base64url(nonce, ciphertext, tag), or null when no key is set. */
  encrypt(code: string): string | null {
    if (!this.key) return null;
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce);
    const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
    return 'v1.' + Buffer.concat([nonce, body, cipher.getAuthTag()]).toString('base64url');
  }

  /** The code, or null when it can't be recovered (no key, nothing stored, or the key was changed). */
  decrypt(stored: string | null): string | null {
    if (!this.key || !stored?.startsWith('v1.')) return null;
    try {
      const data = Buffer.from(stored.slice(3), 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12), { authTagLength: 16 });
      decipher.setAuthTag(data.subarray(-16));
      return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString('utf8');
    } catch {
      console.error('A stored booking access code could not be decrypted. Was MANAGEMENT_LINK_KEY changed?');
      return null;
    }
  }
}
