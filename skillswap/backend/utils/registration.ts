import { escapeRegex } from './sanitize.ts';

export const registrationConflict = 'This registration number is already in use. Check your number or contact support.';

export function normalizeRegistration(value: string) {
  const clean = value.trim().toUpperCase().replace(/\s+/g, '');
  return clean.replace(/^((?:FA|SP)\d{2})-?([A-Z]{2,6})-?(\d{3,4})$/, '$1-$2-$3');
}

// Match older records even if they were entered with different spacing or case.
export function registrationPattern(value: string) {
  const normalized = normalizeRegistration(value);
  const pattern = /^(FA|SP)\d{2}-[A-Z]{2,6}-\d{3,4}$/.test(normalized)
    ? normalized.split('-').join('\\s*-?\\s*')
    : escapeRegex(normalized);
  return new RegExp('^\\s*' + pattern + '\\s*$', 'i');
}

export function duplicateRegistration(error: unknown) {
  const conflict = error as { code?: number; keyPattern?: { regNo?: number } };
  return conflict?.code === 11000 && Boolean(conflict.keyPattern?.regNo);
}
