import { LinkVault } from './crypto';
import { LocalClock } from './dates';
import {
  InMemoryAppointmentRepository, InMemoryNotificationEventRepository, InMemoryOfficePolicyRepository,
  InMemoryRateLimitRepository, InMemoryStaffAccountRepository, InMemoryWaitlistRepository,
} from './repositories/memory';
import {
  supabaseAdmin, SupabaseAppointmentRepository, SupabaseNotificationEventRepository, SupabaseOfficePolicyRepository,
  SupabaseRateLimitRepository, SupabaseStaffAccountRepository, SupabaseWaitlistRepository,
} from './repositories/supabase';
import { AppointmentService } from './services/AppointmentService';
import { Catalog } from './services/Catalog';
import { EgovVerifier } from './services/EgovVerifier';
import { PhilippineHolidayCalendar } from './services/holidays';
import { IdScanner } from './services/IdScanner';
import { NotificationService } from './services/NotificationService';
import { RateLimiter } from './services/RateLimiter';
import { StaffAuth } from './services/StaffAuth';
import { VerificationPass } from './services/verification';
import { WaitlistService } from './services/WaitlistService';

/** An environment variable, trimmed, or null when it's missing or blank. Read at run time, never at build time. */
export const env = (name: string): string | null => process.env[name]?.trim() || null;

/**
 * Puts the services together from the environment variables (all listed in .env.example).
 *
 * Bookings go to Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) are set, as on
 * the live site; without them (a quick local run) they are kept in memory.
 */
function createApp() {
  const clock = new LocalClock(env('APP_TIMEZONE') ?? 'Asia/Manila');
  const catalog = new Catalog();
  const vault = new LinkVault(env('MANAGEMENT_LINK_KEY'));

  const supabaseUrl = env('SUPABASE_URL');
  const supabaseKey = env('SUPABASE_SERVICE_ROLE_KEY') ?? env('SUPABASE_SECRET_KEY');
  const db = supabaseUrl && supabaseKey ? supabaseAdmin(supabaseUrl, supabaseKey) : null;
  const store = db ? {
    appointments: new SupabaseAppointmentRepository(db, catalog),
    policies: new SupabaseOfficePolicyRepository(db),
    staff: new SupabaseStaffAccountRepository(db),
    events: new SupabaseNotificationEventRepository(db),
    waitlist: new SupabaseWaitlistRepository(db),
    limits: new SupabaseRateLimitRepository(db),
  } : {
    appointments: new InMemoryAppointmentRepository(),
    policies: new InMemoryOfficePolicyRepository(),
    staff: new InMemoryStaffAccountRepository(),
    events: new InMemoryNotificationEventRepository(),
    waitlist: new InMemoryWaitlistRepository(),
    limits: new InMemoryRateLimitRepository(),
  };
  const limits = new RateLimiter(store.limits, supabaseKey ?? 'local');

  const appointments = new AppointmentService(store.appointments, catalog, clock, new PhilippineHolidayCalendar(), store.policies, vault);
  const notifications = new NotificationService(appointments, store.events, vault, clock, limits, {
    apiKey: env('RESEND_API_KEY'), from: env('RESEND_FROM_EMAIL'),
    publicBaseUrl: env('PUBLIC_BASE_URL'), endpoint: env('RESEND_API_URL'),
  });
  const staff = new StaffAuth(store.staff, catalog, clock, limits,
    env('STAFF_ADMIN_USERNAME'), env('STAFF_ADMIN_PASSWORD'), env('STAFF_SESSION_SECRET'));

  // "Verify with eGovPH" and "Scan your ID". When either is on, the booking page asks for one first; otherwise
  // anyone can book.
  const egovUrl = env('EGOV_BASE_URL'), egovCode = env('EGOV_PARTNER_CODE'), egovSecret = env('EGOV_PARTNER_SECRET');
  const egov = egovUrl && egovCode && egovSecret ? new EgovVerifier(egovUrl, egovCode, egovSecret) : null;
  const assemblyAiKey = env('ASSEMBLYAI_API_KEY')?.replace(/^["']+|["']+$/g, '').trim() || null;   // tolerates pasted quotes
  const idScanner = assemblyAiKey ? new IdScanner(assemblyAiKey, env('ID_SCAN_MODEL') ?? 'claude-sonnet-5-5',
    env('ID_SCAN_GATEWAY_URL') ?? 'https://llm-gateway.assemblyai.com/v1/chat/completions', clock) : null;
  // passes are signed with a key derived from the server's own secrets, so every instance agrees
  const passes = egov || idScanner
    ? new VerificationPass(env('VERIFY_PASS_SECRET') ?? `${egovSecret}|${assemblyAiKey}`, clock.now) : null;

  if (!db) console.log('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set: bookings are kept in memory only.');
  if (!staff.configured) console.log('Staff login is off until STAFF_ADMIN_PASSWORD (12 characters or more) and a 32-character STAFF_SESSION_SECRET are set.');
  if (!notifications.canSendConfirmation) console.log('Booking email is off until RESEND_API_KEY, RESEND_FROM_EMAIL and PUBLIC_BASE_URL are set.');
  else if (!notifications.configured) console.log('Booking confirmation emails are on; reminders also need MANAGEMENT_LINK_KEY.');

  return {
    catalog, appointments, notifications, staff, egov, idScanner, passes, limits,
    waitlist: new WaitlistService(appointments, store.waitlist, notifications),
    persistent: db !== null,
  };
}

let instance: ReturnType<typeof createApp> | undefined;

/** The one set of services this server uses, made on the first request. */
export const app = () => (instance ??= createApp());

/** Filling a day with demo bookings is only for test servers. */
export const demoSeedAllowed = () => env('ALLOW_DEMO_SEED')?.toLowerCase() === 'true';
