import crypto from 'node:crypto';

export type OAuthProvider = 'google' | 'facebook' | 'twitter';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;

const RESET_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_PASSWORD_RESETS = 1000;
const MAX_RESET_ATTEMPTS = 5;

interface PendingOAuthState {
  provider: OAuthProvider;
  nonceHash: string;
  codeVerifier?: string;
  expiresAt: number;
}

interface PendingPasswordReset {
  codeHash: string;
  attempts: number;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __skillswapOAuthStates?: Map<string, PendingOAuthState>;
  __skillswapPasswordResets?: Map<string, PendingPasswordReset>;
};

const pendingStates = (globalStore.__skillswapOAuthStates ??= new Map());
const passwordResets = (globalStore.__skillswapPasswordResets ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';

export function getAppUrl(): string {
  const raw = process.env['APP_URL']?.trim() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  if (process.env['APP_URL']?.trim()) {
    return originHeader === getExpectedOrigin();
  }
  return originHeader === 'http://localhost:3000' || originHeader === 'http://127.0.0.1:3000';
}

export function getRedirectUri(provider: OAuthProvider): string {
  return `${getAppUrl()}/auth/callback/${provider}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function generatePkcePair(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(
  provider: OAuthProvider,
  codeVerifier?: string
): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    provider,
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  provider: OAuthProvider,
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; codeVerifier?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use

  if (entry.provider !== provider || entry.expiresAt <= Date.now()) {
    return { valid: false };
  }

  const valid = timingSafeHexEqual(entry.nonceHash, sha256Hex(cookieNonce));
  return valid ? { valid: true, codeVerifier: entry.codeVerifier } : { valid: false };
}

export function createPasswordResetCode(normalizedEmail: string): string {
  const now = Date.now();
  for (const [key, entry] of passwordResets.entries()) {
    if (entry.expiresAt <= now) passwordResets.delete(key);
  }
  while (passwordResets.size >= MAX_PASSWORD_RESETS) {
    const oldestKey = passwordResets.keys().next().value;
    if (!oldestKey) break;
    passwordResets.delete(oldestKey);
  }

  const code = String(crypto.randomInt(100000, 1000000));
  passwordResets.set(normalizedEmail, {
    codeHash: sha256Hex(`${normalizedEmail}:${code}`),
    attempts: 0,
    expiresAt: now + RESET_TTL_MS,
  });
  return code;
}

export function verifyAndConsumeResetCode(
  normalizedEmail: string,
  submittedCode: string
): { valid: boolean; reason?: string } {
  const entry = passwordResets.get(normalizedEmail);
  if (!entry) {
    return { valid: false, reason: 'Invalid or expired reset code.' };
  }
  if (entry.expiresAt <= Date.now()) {
    passwordResets.delete(normalizedEmail);
    return { valid: false, reason: 'Reset code has expired. Please request a new one.' };
  }
  if (entry.attempts >= MAX_RESET_ATTEMPTS) {
    passwordResets.delete(normalizedEmail);
    return { valid: false, reason: 'Too many invalid attempts. Please request a new reset code.' };
  }

  entry.attempts += 1;
  const expected = sha256Hex(`${normalizedEmail}:${submittedCode.trim()}`);
  if (!timingSafeHexEqual(entry.codeHash, expected)) {
    return { valid: false, reason: 'Invalid or expired reset code.' };
  }

  passwordResets.delete(normalizedEmail);
  return { valid: true };
}

export function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Authentication successful. This window will close automatically.'
    : 'Authentication failed. You can close this window and try again.';

  return `<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>Sign In Callback</title></head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/auth';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
