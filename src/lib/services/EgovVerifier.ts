import { BookingError, Unavailable } from '../errors';
import { address, text, type VerifiedPerson } from './verification';

/**
 * Checks that the person booking is a real, verified citizen, using eGov SSO ("Login as eGov").
 *
 * The eGovPH widget on the booking page runs the citizen's OTP and eGov PIN and gives the browser a single-use
 * exchange code. redeem() trades that code for the citizen's profile on the server (the partner secret never
 * reaches the browser); VerificationPass then vouches for them.
 *
 * Only the eGov ID, name, email, mobile and address are read. The rest of the profile (national ID, photo,
 * signature) is dropped as soon as it arrives and is never logged.
 */
export class EgovVerifier {
  /** Both are safe to send to the browser: the widget needs them. */
  readonly baseUrl: string;

  constructor(baseUrl: string, readonly partnerCode: string, private readonly partnerSecret: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  /** Trades the widget's exchange code for the verified citizen. */
  async redeem(exchangeCode: string | undefined): Promise<VerifiedPerson> {
    if (!exchangeCode?.trim() || exchangeCode.length > 200) {
      throw new BookingError('eGovPH verification did not finish. Please try again.');
    }
    const token = await this.post('/api/token', {
      exchange_code: exchangeCode.trim(),
      scope: 'SSO_AUTHENTICATION',
      partner_code: this.partnerCode,
      partner_secret: this.partnerSecret,
    });
    const accessToken = text(token.access_token);
    if (!accessToken) throw unavailable('no access token');

    const profile = (await this.post('/api/partner/sso_authentication', {}, accessToken)).data as Record<string, unknown>;
    if (!profile || typeof profile !== 'object') throw unavailable('no profile data');

    const id = text(profile.uniqid);
    const fullName = ['first_name', 'middle_name', 'last_name', 'suffix'].map((k) => text(profile[k])).filter(Boolean).join(' ');
    if (!id || !fullName) {
      throw new BookingError('Your eGovPH profile did not share your name. Allow name sharing and try again.');
    }
    return {
      id: 'egov:' + id,
      fullName,
      email: text(profile.email)?.toLowerCase() ?? null,
      mobile: localMobile(text(profile.mobile)),
      method: 'eGovPH',
      address: address(text(profile.street), text(profile.barangay), text(profile.municipality), text(profile.province), text(profile.postal)),
    };
  }

  private async post(path: string, body: object, bearer?: string): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', Accept: 'application/json',
          ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw unavailable('no answer');
    }
    if (res.ok) {
      const parsed = await res.json().catch(() => null);
      if (parsed && typeof parsed === 'object') return parsed;
      throw unavailable('unexpected response');
    }
    // never log the body: it may hold personal data
    console.error(`eGov SSO ${path} answered ${res.status}`);
    if (res.status === 422 || res.status === 401) {
      throw new BookingError('Your eGovPH verification expired. Please verify again.');
    }
    throw unavailable('status ' + res.status);
  }
}

function unavailable(why: string): Unavailable {
  console.error('eGov SSO unavailable: ' + why);
  return new Unavailable('eGovPH verification is not available right now. Please try again in a moment.');
}

/** "+639171234567" or "639171234567" → "09171234567"; anything else → null (the user types it). */
function localMobile(raw: string | null): string | null {
  const digits = raw?.replace(/\D/g, '') ?? '';
  if (digits.length === 12 && digits.startsWith('639')) return '0' + digits.slice(2);
  if (digits.length === 11 && digits.startsWith('09')) return digits;
  if (digits.length === 10 && digits.startsWith('9')) return '0' + digits;
  return null;
}
