/**
 * Each city's SAMPLE fee multiplier, the same values as NCR_CITIES' `rate` in src/client/common.js (keep the two in
 * sync). The browser scales the fees it shows with it; the server uses it so the amount charged in the demo payment
 * is exactly the total the applicant saw, without trusting an amount sent by the browser.
 */
const RATES: Record<string, number> = {
  'caloocan': 0.95,
  'las-pinas': 1.00,
  'makati': 1.30,
  'malabon': 0.90,
  'mandaluyong': 1.15,
  'manila': 1.15,
  'marikina': 1.00,
  'muntinlupa': 1.10,
  'navotas': 0.90,
  'paranaque': 1.10,
  'pasay': 1.10,
  'pasig': 1.20,
  'pateros': 0.85,
  'quezon-city': 1.15,
  'san-juan': 1.10,
  'taguig': 1.25,
  'valenzuela': 0.95,
};

export const sampleCityRate = (officeId: string) => RATES[officeId] ?? 1;
