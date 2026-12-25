import { sha256, type LinkVault } from '../crypto';
import { addDays, clockTime, longDate, weekdayDate, type IsoDate, type LocalClock } from '../dates';
import type { Appointment } from '../models/Appointment';
import type { Office } from '../models/Office';
import type { NotificationEventRepository } from '../repositories/types';
import type { AppointmentService, BookingResult } from './AppointmentService';
import { LIMITS, type RateLimiter } from './RateLimiter';

export interface MailSettings {
  apiKey: string | null;
  from: string | null;
  /** The site's address, for links in emails. */
  publicBaseUrl: string | null;
  /** Overridden by tests; Resend's API otherwise. */
  endpoint: string | null;
}

const digest = (text: string) => sha256(text).slice(0, 20);
const when = (a: Appointment) => longDate(a.date) + ' at ' + clockTime(a.time);
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const FINE_PRINT = 'MetroMaya is a student prototype, not a government website. Fees are sample rates';

/** The shared look of the HTML emails: the name on top, the fine print below. */
const emailPage = (body: string) =>
  '<div style="font-family:Arial,Helvetica,sans-serif;color:#3E2416;max-width:560px;margin:0 auto;line-height:1.5">'
  + '<p style="font-size:22px;font-weight:bold;margin:0 0 4px">MetroMaya<span style="color:#EDB24A">.</span></p>'
  + body
  + `<p style="font-size:12px;color:#8C7A6E;margin:18px 0 0">${FINE_PRINT} and no real payments are made.</p></div>`;

const button = (href: string, label: string) =>
  `<p style="margin:0 0 16px"><a href="${esc(href)}" style="display:inline-block;background:#2C3A72;color:#fff;`
  + `text-decoration:none;padding:11px 20px;border-radius:10px;font-weight:bold">${esc(label)}</a></p>`;

const small = (text: string) => `<p style="font-size:13px;color:#6B5446;margin:0 0 6px">${esc(text)}</p>`;

const row = (label: string, value: string) =>
  `<tr><td style="padding:4px 12px 4px 0;color:#8C7A6E;vertical-align:top;white-space:nowrap">${esc(label)}</td>`
  + `<td style="padding:4px 0;font-weight:bold">${esc(value)}</td></tr>`;

/** Transactional email via Resend. Off unless all required server settings are present. */
export class NotificationService {
  private readonly base: string | null;

  constructor(private readonly appointments: AppointmentService, private readonly events: NotificationEventRepository,
              private readonly vault: LinkVault, private readonly clock: LocalClock,
              private readonly limits: RateLimiter, private readonly mail: MailSettings) {
    this.base = mail.publicBaseUrl?.replace(/\/+$/, '') ?? null;
  }

  /** Everything email needs, including the key that lets reminders rebuild the private link later. */
  get configured(): boolean { return this.canSendConfirmation && this.vault.configured; }

  /**
   * The confirmation email only needs Resend and the site address: it goes out right after booking, while the
   * private access code is still in hand, so it doesn't depend on MANAGEMENT_LINK_KEY.
   */
  get canSendConfirmation(): boolean {
    return Boolean(this.mail.apiKey && this.mail.from && this.base
      && /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1):)/.test(this.base));
  }

  /**
   * Sent right after booking: the reference number and the private access code (plus a link that opens the booking
   * directly), so the applicant doesn't have to copy them down.
   */
  async confirmation({ appointment: a, managementToken: code }: BookingResult): Promise<boolean> {
    if (!this.canSendConfirmation || a.demoRecord) return false;
    if (!await this.limits.allow(LIMITS.emailTo, a.applicant.email)) return false;   // the page still shows the code
    const link = this.link(a, code);
    const manage = this.base + '/manage.html';
    const office = a.office.name + ', ' + a.office.address;
    const text = 'Your MetroMaya booking is confirmed.\n\n'
      + `Reference number: ${a.referenceNo}\nPrivate access code: ${code}\n\n`
      + `Service: ${a.service.name}\nBusiness: ${a.business.name}\nWhen: ${when(a)}\nWhere: ${office}\n\n`
      + `To view, move or cancel your booking, open your private link:\n${link}\n`
      + `or go to ${manage} and enter your reference number and access code.\n\n`
      + 'Show your reference number (or the check-in QR on your booking page) at the office.\n'
      + 'Keep the access code private: anyone who has it can change your booking.\n\n'
      + FINE_PRINT + '.';
    const html = emailPage(
      '<p style="margin:0 0 18px">Your booking is confirmed. Keep this email: it has everything you need to manage it.</p>'
      + '<table style="width:100%;border-collapse:collapse;background:#E8EBF6;border-radius:12px"><tr><td style="padding:16px 18px">'
      + '<p style="margin:0;font-size:13px;color:#6B5446">Reference number</p>'
      + `<p style="margin:2px 0 12px;font:bold 22px 'Courier New',monospace;color:#2C3A72;letter-spacing:1px">${esc(a.referenceNo)}</p>`
      + '<p style="margin:0;font-size:13px;color:#6B5446">Private access code</p>'
      + `<p style="margin:2px 0 0;font:15px 'Courier New',monospace;color:#2C3A72;word-break:break-all">${esc(code)}</p>`
      + '</td></tr></table><table style="width:100%;margin:16px 0;font-size:14px">'
      + row('Service', a.service.name) + row('Business', a.business.name) + row('When', when(a)) + row('Where', office) + '</table>'
      + button(link, 'Open my booking')
      + small(`Or go to ${manage} and enter the reference number and access code.`)
      + small('Keep the access code private: anyone who has it can change your booking.'));
    return this.send('confirmation:' + a.referenceNo, a.applicant.email, 'Your MetroMaya booking ' + a.referenceNo, text, html);
  }

  moved(a: Appointment): Promise<boolean> {
    return this.sendWithLink(`moved:${a.referenceNo}:${a.date}:${a.time}`, a, 'MetroMaya appointment time changed',
      (link) => `Your office changed booking ${a.referenceNo} to ${when(a)}.\n\nReview or move it using your private link: ${link}`);
  }

  closure(a: Appointment, reason: string): Promise<boolean> {
    return this.sendWithLink(`closure:${a.referenceNo}:${a.date}:${digest(reason)}`, a, 'MetroMaya office closure affects your booking',
      (link) => `Your office is closed on ${longDate(a.date)} because ${reason}. Booking ${a.referenceNo} needs a new time.\n\n`
        + `Move it using your private link: ${link}`);
  }

  /** Run at least daily. The event log and the provider's idempotency key suppress duplicate reminders. */
  async remindTomorrow(): Promise<number> {
    if (!this.configured) return 0;
    const tomorrow = addDays(this.clock.today(), 1);
    let sent = 0;
    for (const office of this.appointments.catalog.offices) {
      if ((await this.appointments.policy(office.id)).closures.has(tomorrow)) continue;
      for (const a of await this.appointments.listForOffice(office.id, tomorrow, tomorrow)) {
        if (!a.isActive || a.walkIn || a.acceptedAt) continue;
        if (await this.sendWithLink(`reminder:${a.referenceNo}:${tomorrow}`, a, 'MetroMaya appointment reminder',
          (link) => `Reminder: booking ${a.referenceNo} is tomorrow, ${when(a)} at ${office.name}.\n\nManage your booking: ${link}`)) sent++;
      }
    }
    return sent;
  }

  /**
   * Waitlist: a place opened on a day that was fully booked. Goes to everyone waiting for that day; whoever books
   * first gets it. Needs only what the confirmation email needs.
   */
  async placeOpened(office: Office, date: IsoDate, email: string, entryId: string): Promise<boolean> {
    if (!this.canSendConfirmation) return false;
    const day = weekdayDate(date);
    const link = this.base + '/book.html';
    const text = `Good news: a place just opened on ${day} at ${office.name}.\n\n`
      + `You asked us to tell you. Places go to whoever books first, so book soon:\n${link}\n\n`
      + `We only send this once for that day.\n\n${FINE_PRINT}.`;
    const html = emailPage(
      `<p style="margin:0 0 14px">Good news: a place just opened on <strong>${esc(day)}</strong> at ${esc(office.name)}.</p>`
      + '<p style="margin:0 0 16px">Places go to whoever books first, so book soon.</p>'
      + button(link, 'Book a slot')
      + small('You joined the waitlist for this day. We only send this once.'));
    return this.send('waitlist:' + entryId, email, 'A place opened on ' + day, text, html);
  }

  /** An email about an existing booking, whose private link is rebuilt from the encrypted access code. */
  private async sendWithLink(eventKey: string, a: Appointment, subject: string, message: (link: string) => string) {
    const code = this.configured && !a.demoRecord ? this.vault.decrypt(a.managementTokenCiphertext) : null;
    return code ? this.send(eventKey, a.applicant.email, subject, message(this.link(a, code))) : false;
  }

  /** Never throws: a booking is still made when its email can't be sent. */
  private async send(eventKey: string, to: string, subject: string, text: string, html?: string): Promise<boolean> {
    try {
      if (await this.events.hasSent(eventKey)) return false;
      const res = await fetch(this.mail.endpoint ?? 'https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + this.mail.apiKey,
          'Content-Type': 'application/json',
          'Idempotency-Key': digest(eventKey),
        },
        body: JSON.stringify({ from: this.mail.from, to: [to], subject, text, html }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!res.ok) {
        console.error(`Booking email could not be sent (provider status ${res.status}).`);
        return false;
      }
      await this.events.markSent(eventKey);
      return true;
    } catch (e) {
      console.error('Booking email could not be sent: ' + (e instanceof Error ? e.name : typeof e));
      return false;
    }
  }

  /** The access code goes after "#", which browsers never send to a server. */
  private link(a: Appointment, code: string): string {
    return `${this.base}/manage.html?ref=${encodeURIComponent(a.referenceNo)}#access=${encodeURIComponent(code)}`;
  }
}
