import { InvalidInput } from '../errors';

const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/;
/** A Philippine mobile number: exactly 11 digits, starting with 09 (e.g. 09171234567). */
const PHONE = /^09\d{9}$/;

/** The owner or representative who books the slot. Validates its own contact details. */
export class Applicant {
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  /** Who verified before booking ("egov:…" or "id:…"), or null when verification is off. */
  readonly verifiedId: string | null;

  constructor(fullName: string | null | undefined, email: string | null | undefined,
              phone: string | null | undefined, verifiedId?: string | null) {
    if (!fullName || fullName.trim().length < 2) throw new InvalidInput("Please enter the owner's full name.");
    if (!email || !EMAIL.test(email.trim())) throw new InvalidInput('Please enter a valid email address.');
    if (!phone || !PHONE.test(phone.trim())) {
      throw new InvalidInput('Enter an 11-digit mobile number starting with 09, e.g. 09171234567.');
    }
    this.fullName = fullName.trim();
    this.email = email.trim().toLowerCase();
    this.phone = phone.trim();
    this.verifiedId = verifiedId?.trim() || null;
  }

  get isVerified(): boolean { return this.verifiedId !== null; }
}
