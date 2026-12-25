import { hmac, sameSecret } from '../crypto';
import type { Clock } from '../dates';
import { BookingError } from '../errors';

/** Each part may be null. `line1` is the unit/house number, street and subdivision only. */
export interface Address {
  line1: string | null; barangay: string | null; city: string | null; province: string | null; zip: string | null;
}

/** Someone who proved who they are before booking. */
export interface VerifiedPerson {
  /** Stable ID used to cap their bookings: "egov:" + eGov SSO's uniqid, or "id:" + a hash of the scanned ID. */
  id: string;
  /** The name to book under, taken from eGovPH or the ID. */
  fullName: string;
  /** From eGovPH when shared. */
  email: string | null;
  /** 09XXXXXXXXX, from eGovPH when shared. */
  mobile: string | null;
  /** "eGovPH" or the scanned document's type, e.g. "Philippine Driver's License". */
  method: string;
  /** The address on the ID or eGovPH profile, to prefill the form. Never stored. */
  address: Address | null;
}

/** Null when nothing useful was read. */
export function address(line1: string | null, barangay: string | null, city: string | null,
                        province: string | null, zip: string | null): Address | null {
  if (!line1 && !barangay && !city) return null;
  const digits = zip?.replace(/\D/g, '') ?? '';
  return { line1, barangay, city, province, zip: digits.length === 4 ? digits : null };
}

/** Text from an outside service: trimmed, with "", "null", "N/A" and "none" treated as missing. */
export function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return !s || /^(null|n\/a|none)$/i.test(s) ? null : s;
}

const TTL_SECONDS = 30 * 60;

/**
 * A short-lived, tamper-proof pass saying "this browser verified as this person" (via eGovPH or an ID scan).
 * The booking must carry it, and the booker's name and ID are read from it, never from the form. It's HMAC-signed
 * and holds no state on the server, so it survives restarts and works across instances.
 */
export class VerificationPass {
  private readonly key: string;

  /** `secret` is any server-only secret; the pass key is derived from it. */
  constructor(secret: string, private readonly now: Clock) {
    this.key = 'metromaya-verify-pass:' + secret;
  }

  private seconds(): number { return Math.floor(this.now().getTime() / 1000); }

  issue(p: VerifiedPerson): string {
    const claims = { id: p.id, name: p.fullName, method: p.method, exp: this.seconds() + TTL_SECONDS };
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return payload + '.' + hmac(this.key, payload).toString('base64url');
  }

  /** The person a pass was issued to; throws if it's missing, forged or expired. */
  check(pass: string | undefined): { id: string; fullName: string } {
    const again = 'Please verify again (eGovPH or ID scan) before booking.';
    if (!pass?.trim()) throw new BookingError('Verify with eGovPH or scan your ID before booking.');
    const [payload, signature = ''] = pass.split('.');
    if (!payload || !sameSecret(Buffer.from(signature, 'base64url'), hmac(this.key, payload))) throw new BookingError(again);
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (this.seconds() > claims.exp) throw new BookingError('Your verification expired. ' + again);
    return { id: claims.id, fullName: claims.name };
  }
}
