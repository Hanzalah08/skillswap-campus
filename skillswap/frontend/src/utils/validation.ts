import { safeJoin } from './skillFields.ts';

export type PasswordStrengthLevel = 'weak' | 'medium' | 'strong';

export interface PasswordEvaluation {
  level: PasswordStrengthLevel;
  label: 'Weak' | 'Medium' | 'Strong';
  score: 0 | 1 | 2 | 3;
  checks: {
    minLength: boolean;
    hasLower: boolean;
    hasUpper: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
  metCount: number;
  suggestion: string;
}

const STRICT_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function validateEmail(rawEmail: string): { valid: boolean; error: string } {
  const email = rawEmail.trim();
  if (!email) {
    return { valid: false, error: 'Email address is required.' };
  }
  if (email.length > 120) {
    return { valid: false, error: 'Email address is too long.' };
  }
  if (email.includes('..') || email.startsWith('.') || email.includes('@.') || email.includes('.@')) {
    return { valid: false, error: 'Enter a valid email address (invalid dot placement).' };
  }
  if (!STRICT_EMAIL_REGEX.test(email)) {
    return { valid: false, error: 'Enter a valid email address (e.g. name@cuilahore.edu.pk).' };
  }
  return { valid: true, error: '' };
}

export function evaluatePasswordStrength(password: string): PasswordEvaluation {
  const checks = {
    minLength: password.length >= 8,
    hasLower: /[a-z]/.test(password),
    hasUpper: /[A-Z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  const charClasses = [checks.hasLower, checks.hasUpper, checks.hasNumber, checks.hasSymbol].filter(Boolean).length;
  const metCount = (checks.minLength ? 1 : 0) + charClasses;

  if (!password) {
    return {
      level: 'weak',
      label: 'Weak',
      score: 0,
      checks,
      metCount: 0,
      suggestion: 'Use at least 8 characters with uppercase, lowercase, numbers, and symbols.',
    };
  }

  // Weak: shorter than 8 chars or fewer than 3 character classes
  if (!checks.minLength || charClasses < 3) {
    const missing: string[] = [];
    if (!checks.minLength) missing.push('at least 8 characters');
    if (!checks.hasUpper) missing.push('an uppercase letter');
    if (!checks.hasLower) missing.push('a lowercase letter');
    if (!checks.hasNumber) missing.push('a number');
    if (!checks.hasSymbol) missing.push('a special symbol');

    return {
      level: 'weak',
      label: 'Weak',
      score: 1,
      checks,
      metCount,
      suggestion: `Weak password — cannot sign up yet. Add ${safeJoin(missing.slice(0, 2), ' and ')}.`,
    };
  }

  // Strong: at least 10 chars with all 4 classes, OR 8+ chars with all 4 classes
  if (charClasses === 4 && password.length >= 10) {
    return {
      level: 'strong',
      label: 'Strong',
      score: 3,
      checks,
      metCount,
      suggestion: 'Strong password — meets all security requirements.',
    };
  }

  // Medium: 8+ chars with 3 classes (or 8-9 chars with 4 classes)
  const tip = !checks.hasSymbol
    ? 'Add a special character (!@#$) for a Strong password.'
    : password.length < 10
    ? 'Use 10+ characters for a Strong password.'
    : 'Add the missing character type for a Strong password.';

  return {
    level: 'medium',
    label: 'Medium',
    score: 2,
    checks,
    metCount,
    suggestion: `Medium strength — accepted for sign up. ${tip}`,
  };
}

export function generateStrongPassword(length = 14): string {
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#$%&*?';
  const all = lower + upper + digits + symbols;

  const pick = (pool: string): string => {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };

  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  while (chars.length < length) {
    chars.push(pick(all));
  }

  // Fisher-Yates shuffle using crypto RNG
  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    window.crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return safeJoin(chars, '');
}
