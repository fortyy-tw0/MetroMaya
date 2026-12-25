import { hashPassword, hmac, randomToken, sameSecret, sha256, verifyPassword } from '../crypto';
import type { LocalClock } from '../dates';
import { AccessDenied, InvalidInput, NotFound } from '../errors';
import { StaffAccount, USERNAME, type Role } from '../models/StaffAccount';
import type { StaffAccountRepository } from '../repositories/types';
import type { Catalog } from './Catalog';
import { LIMITS, type RateLimiter } from './RateLimiter';

const SESSION_SECONDS = 8 * 60 * 60;
const MIN_PASSWORD = 12;

/** Password login and stateless, signed eight-hour staff sessions. */
export class StaffAuth {
  private readonly adminUsername: string;
  private readonly sessionKey: string | null;
  private readonly adminPassword: string | null;

  constructor(private readonly accounts: StaffAccountRepository, private readonly catalog: Catalog,
              private readonly clock: LocalClock, private readonly limits: RateLimiter, adminUsername: string | null,
              adminPassword: string | null, sessionSecret: string | null) {
    this.adminUsername = adminUsername?.toLowerCase() ?? 'admin';
    if (!USERNAME.test(this.adminUsername)) throw new Error('STAFF_ADMIN_USERNAME has an invalid format.');
    this.adminPassword = adminPassword && adminPassword.length >= MIN_PASSWORD ? adminPassword : null;
    this.sessionKey = sessionSecret && sessionSecret.length >= 32 ? sessionSecret : null;
  }

  get configured(): boolean { return this.adminPassword !== null && this.sessionKey !== null; }

  private seconds(): number { return Math.floor(this.clock.now().getTime() / 1000); }

  /**
   * Failed tries are counted per connection (`visitor`), not per account: locking the account itself would let
   * anyone keep the real admin out by guessing badly on purpose.
   */
  async login(username: string | undefined, password: string | undefined, visitor: string) {
    if (!this.configured) throw new AccessDenied(503, 'Staff login needs STAFF_ADMIN_PASSWORD (12 characters or more) and STAFF_SESSION_SECRET (32 or more) on the server.');
    const name = username?.trim().toLowerCase() ?? '';
    const target = visitor + '|' + name;
    // counted before checking, so that many tries at the same moment can't slip through
    await this.limits.check(LIMITS.loginAny, visitor);
    await this.limits.check(LIMITS.login, target);
    const account = await this.account(name);
    const valid = account?.active && password !== undefined && (name === this.adminUsername
      ? sameSecret(this.adminPassword!, password) : await verifyPassword(password, account.passwordHash));
    if (!account || !valid) throw new AccessDenied(401, 'Username or password is incorrect.');
    await Promise.all([this.limits.forgive(LIMITS.loginAny, visitor), this.limits.forgive(LIMITS.login, target)]);
    const now = this.seconds();
    const payload = Buffer.from(`${name}:${now + SESSION_SECONDS}:${this.credentialVersion(account)}`).toString('base64url');
    const unsigned = payload + '.' + randomToken(12);
    return { token: unsigned + '.' + this.sign(unsigned), account };
  }

  async authenticate(authorization: string | null): Promise<StaffAccount> {
    if (!this.configured) throw new AccessDenied(503, 'Staff login is not configured on this server.');
    if (!authorization?.startsWith('Bearer ')) throw new AccessDenied(401, 'Sign in to continue.');
    const parts = authorization.slice(7).split('.');
    if (parts.length !== 3 || !sameSecret(this.sign(parts[0] + '.' + parts[1]), parts[2])) {
      throw new AccessDenied(401, 'Your staff session is invalid. Sign in again.');
    }
    const [name, expiry, version] = Buffer.from(parts[0], 'base64url').toString('utf8').split(':');
    const account = Number(expiry) > this.seconds() ? await this.account(name) : null;
    if (!account?.active || !sameSecret(version, this.credentialVersion(account))) {
      throw new AccessDenied(401, 'Your staff session has expired. Sign in again.');
    }
    return account;
  }

  requireRole(account: StaffAccount, ...roles: Role[]): void {
    if (!roles.includes(account.role)) throw new AccessDenied(403, 'Your role cannot use this feature.');
  }

  /** The office a request is about: the one an admin names, or the staff member's own. */
  officeFor(account: StaffAccount, requested: string | undefined): string {
    const office = requested?.trim() ? requested : null;
    if (account.role === 'ADMIN') {
      if (!office) throw new InvalidInput('Choose an office.');
      return this.catalog.office(office).id;
    }
    if (office && account.officeId !== office) throw new AccessDenied(403, 'This booking belongs to another office.');
    return account.officeId!;
  }

  requireOffice(account: StaffAccount, officeId: string): void {
    if (account.role !== 'ADMIN' && account.officeId !== officeId) {
      throw new AccessDenied(404, 'Booking not found for your office.');
    }
  }

  // ---- accounts (IT admin) ----

  async create(username: string | undefined, password: string | undefined, role: Role, officeId: string | undefined) {
    const passwordHash = await this.newPassword(password);
    const name = username?.trim().toLowerCase() ?? '';
    if (name === this.adminUsername || await this.accounts.find(name)) throw new InvalidInput('That username is already in use.');
    const account = new StaffAccount(name, passwordHash, role, role === 'ADMIN' ? null : this.catalog.office(officeId).id, true);
    await this.accounts.save(account);
    return account;
  }

  /** Idempotent provisioning of a distinct district-head account for every Metro Manila office. */
  async seedDistrictHeads() {
    const issued: { username: string; officeId: string; temporaryPassword: string }[] = [];
    for (const office of this.catalog.offices) {
      const username = 'head.' + office.id;
      if (await this.accounts.find(username)) continue;
      const temporaryPassword = randomToken(24);
      await this.create(username, temporaryPassword, 'DISTRICT_HEAD', office.id);
      issued.push({ username, officeId: office.id, temporaryPassword });
    }
    return issued;
  }

  async users() { return (await this.accounts.all()).map((a) => a.toPublic()); }

  async setActive(username: string, active: boolean) {
    const a = await this.managedAccount(username);
    return this.replace(new StaffAccount(a.username, a.passwordHash, a.role, a.officeId, active));
  }

  async resetPassword(username: string, password: string | undefined) {
    const passwordHash = await this.newPassword(password);
    const a = await this.managedAccount(username);
    return this.replace(new StaffAccount(a.username, passwordHash, a.role, a.officeId, a.active));
  }

  private async replace(account: StaffAccount) {
    await this.accounts.save(account);
    return account;
  }

  private newPassword(password: string | undefined): Promise<string> {
    if (!password || password.length < MIN_PASSWORD) {
      throw new InvalidInput(`Use a password of at least ${MIN_PASSWORD} characters.`);
    }
    return hashPassword(password);
  }

  private async managedAccount(username: string): Promise<StaffAccount> {
    const name = username.trim().toLowerCase();
    if (name === this.adminUsername) throw new InvalidInput('Change the bootstrap admin password in the server environment.');
    const account = await this.accounts.find(name);
    if (!account) throw new NotFound('Staff account not found.');
    return account;
  }

  private async account(username: string): Promise<StaffAccount | null> {
    return username === this.adminUsername
      ? new StaffAccount(username, '', 'ADMIN', null, true) : this.accounts.find(username);
  }

  /** Changes with the password, so a reset ends the sessions signed before it. */
  private credentialVersion(a: StaffAccount): string {
    return sha256(a.username === this.adminUsername ? this.adminPassword! : a.passwordHash).slice(0, 20);
  }

  private sign(payload: string): string { return hmac(this.sessionKey!, payload).toString('base64url'); }
}
