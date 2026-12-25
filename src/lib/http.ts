import type { APIContext, APIRoute } from 'astro';
import { app } from './app';
import { parseDate } from './dates';
import { AppError, InvalidInput, NotFound } from './errors';
import { appointmentData } from './json';
import type { Appointment } from './models/Appointment';
import type { Role, StaffAccount } from './models/StaffAccount';
import { LIMITS, network, type Limit } from './services/RateLimiter';

/** Form fields or query parameters. A missing one is undefined. */
export type Fields = Partial<Record<string, string>>;

const MAX_FORM_BYTES = 16 * 1024;

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** Wraps a route: what it returns becomes JSON, and any error becomes `{ error }` with a message fit to show. */
export function api(handler: (ctx: APIContext) => unknown): APIRoute {
  return async (ctx) => {
    try {
      const result = await handler(ctx);
      return result instanceof Response ? result : json(result);
    } catch (e) {
      if (e instanceof AppError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on our side. Please try again.' }, 500);
    }
  };
}

/** The connection a request comes from. Vercel sets the address itself, so a visitor can't fake it. */
export function visitor(ctx: APIContext): string {
  try {
    return network(ctx.clientAddress);
  } catch {
    return 'unknown';   // the server couldn't tell
  }
}

/** Counts this request against the visitor's limits; throws when one is used up. */
export async function limit(ctx: APIContext, ...limits: Limit[]): Promise<void> {
  for (const each of limits) await app().limits.check(each, visitor(ctx));
}

/** A route opened with a booking's private access code. Only wrong codes count towards the limit. */
export function managedApi(handler: (ctx: APIContext, code: string | null) => unknown): APIRoute {
  return api(async (ctx) => {
    app().limits.refuseIfFull(LIMITS.wrongCode, visitor(ctx));
    try {
      return await handler(ctx, ctx.request.headers.get('X-Management-Token'));
    } catch (e) {
      if (e instanceof NotFound) await limit(ctx, LIMITS.wrongCode);
      throw e;
    }
  });
}

/** A route for staff: signs the caller in first, then checks their role (any role when none are named). */
export function staffApi(roles: Role[], handler: (ctx: APIContext, user: StaffAccount) => unknown): APIRoute {
  return api(async (ctx) => {
    const { staff } = app();
    const user = await staff.authenticate(ctx.request.headers.get('Authorization'));
    if (roles.length) staff.requireRole(user, ...roles);
    return handler(ctx, user);
  });
}

/** A staff route about one booking, which has to belong to the caller's office. */
export function bookingApi(roles: Role[], handler: (ctx: APIContext, user: StaffAccount, booking: Appointment) => unknown): APIRoute {
  return staffApi(roles, async (ctx, user) => {
    const { staff, appointments } = app();
    const booking = await appointments.find(ctx.params.ref!);
    staff.requireOffice(user, booking.office.id);
    return handler(ctx, user, booking);
  });
}

/** ?from=&to=&officeId=. The bookings of the caller's office, today's when no dates are given. */
export async function officeBookings(ctx: APIContext, user: StaffAccount) {
  const { staff, appointments } = app();
  const q = query(ctx);
  const officeId = staff.officeFor(user, q.officeId);
  const from = parseDate(q.from ?? appointments.today());
  const bookings = await appointments.listForOffice(officeId, from, parseDate(q.to ?? from));
  return { officeId, bookings: bookings.map(appointmentData) };
}

/** Answers any method a route doesn't handle. */
export const unknownEndpoint: APIRoute = () => json({ error: 'Unknown API endpoint.' }, 404);
export const unknownStaffEndpoint = staffApi([], () => json({ error: 'Unknown staff endpoint.' }, 404));

export const query = (ctx: APIContext): Fields => Object.fromEntries(ctx.url.searchParams);

/** The body, refusing to read more than `max` bytes of it. */
export async function readBody(request: Request, max: number, tooLarge: string): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > max) throw new InvalidInput(tooLarge);
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

/** A form-encoded body. */
export async function readForm(ctx: APIContext): Promise<Fields> {
  const body = await readBody(ctx.request, MAX_FORM_BYTES, 'Request is too large.');
  return Object.fromEntries(new URLSearchParams(body.toString('utf8')));
}

export function parseEmployees(raw: string | undefined): number {
  if (!/^[+-]?\d{1,9}$/.test(raw?.trim() ?? '')) throw new InvalidInput('Number of employees must be a whole number.');
  return Number(raw);
}
