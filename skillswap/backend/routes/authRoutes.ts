import { duplicateRegistration, normalizeRegistration, registrationConflict, registrationPattern } from '../utils/registration.ts';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { Skill, User } from '../config/db.ts';
import {
  signAccessToken,
  setSessionCookie,
  clearSessionCookie,
  verifyToken,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { cleanStringArray } from '../utils/sanitize.ts';
import { normalizeSkillFields, normalizeUserFields } from '../utils/skillFields.ts';
import { inferSkillCategory } from '../utils/skillSearch.ts';
import {
  createPasswordResetCode,
  isAllowedRequestOrigin,
  verifyAndConsumeResetCode,
} from '../utils/oauthHelpers.ts';

const router = Router();

const STRICT_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isStrictEmail(email: string): boolean {
  if (!email || email.includes('..') || email.startsWith('.') || email.includes('@.') || email.includes('.@')) {
    return false;
  }
  return STRICT_EMAIL_REGEX.test(email);
}

function isAtLeastMediumPassword(password: string): boolean {
  if (password.length < 8) return false;
  const classes = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
  return classes >= 3;
}

const strictEmailField = z
  .string()
  .trim()
  .max(120)
  .refine(isStrictEmail, 'Enter a valid email address (e.g. name@cuilahore.edu.pk)');

const strongOrMediumPasswordField = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100)
  .refine(
    isAtLeastMediumPassword,
    'Password is too weak. Use at least 8 characters with 3 of: uppercase, lowercase, number, or symbol.'
  );

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: strictEmailField,
    password: strongOrMediumPasswordField,
    regNo: z.preprocess(
      (value) => value ?? '',
      z.string().trim().min(1, 'Registration number is required.').max(30)
    ),
    department: z.preprocess(
      (value) => value ?? '',
      z.string().trim().min(1, 'Department is required.').max(80)
    ),
    semester: z.preprocess(
      (value) => (value === undefined || value === null || value === '' ? '' : value),
      z.coerce
        .number()
        .int()
        .min(1, 'Semester is required.')
        .max(12, 'Select a valid semester.')
    ),
    skillsToTeach: z.array(z.string()).optional(),
    skillsToLearn: z.array(z.string()).optional(),
    teachSkills: z.array(z.string()).optional(),
    learnSkills: z.array(z.string()).optional(),
    canTeach: z.array(z.string()).optional(),
    wantsToLearn: z.array(z.string()).optional(),
  });

const loginSchema = z.object({
  email: strictEmailField,
  password: z.string().min(1, 'Password is required'),
});

const forgotPasswordSchema = z.object({
  email: strictEmailField,
});

const resetPasswordSchema = z.object({
  email: strictEmailField,
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
  newPassword: strongOrMediumPasswordField,
});

function sanitizeUser(doc: unknown) {
  const user = normalizeUserFields(doc);
  delete user.passwordHash;
  return user;
}

router.post('/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const { name, email, password, regNo, department, semester } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const registration = normalizeRegistration(regNo);
    if (await User.findOne({ department, regNo: registrationPattern(registration) }).select('_id')) {
      res.status(409).json({ error: registrationConflict });
      return;
    }
    const skillFields = normalizeSkillFields(parsed.data);
    const cleanedTeach = cleanStringArray(skillFields.skillsToTeach);
    const cleanedLearn = cleanStringArray(skillFields.skillsToLearn);

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'student',
      regNo: registration,
      registrationClaimed: true,
      department,
      semester,
      skillsToTeach: cleanedTeach,
      skillsToLearn: cleanedLearn,
      isOnline: false,
      lastSeen: new Date(),
    });

    const initialSkills = [
      ...cleanedTeach.map((s) => ({
        owner: String(created._id),
        name: s,
        category: inferSkillCategory(s),
        description: `Teaching ${s} through peer skill swaps.`,
        level: 'Intermediate',
        type: 'teach',
        tags: [],
      })),
      ...cleanedLearn.map((s) => ({
        owner: String(created._id),
        name: s,
        category: inferSkillCategory(s),
        description: `Looking for a peer mentor to learn ${s}.`,
        level: 'Beginner',
        type: 'learn',
        tags: [],
      })),
    ];
    if (initialSkills.length > 0) {
      await Skill.create(initialSkills);
    }

    res.status(201).json({
      ok: true,
      message: 'Account created successfully. Please sign in to continue.',
      user: sanitizeUser(created),
    });
  } catch (err) {
    if (duplicateRegistration(err)) {
      res.status(409).json({ error: registrationConflict });
      return;
    }
    res.status(500).json({ error: (err as Error).message || 'Registration failed' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
      return;
    }

    const { email, password } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.isBlocked) {
      res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(401).json({
        error: 'This account uses social sign-in. Continue with your connected provider or reset your password.',
      });
      return;
    }

    const valid = await bcrypt.compare(password, String(user.passwordHash));
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const updated = await User.findByIdAndUpdate(
      String(user._id),
      { isOnline: true, lastSeen: new Date() },
      { returnDocument: 'after' }
    );

    const role = user.role === 'admin' ? 'admin' : 'student';
    const token = signAccessToken({
      userId: String(user._id),
      role,
      email: normalizedEmail,
    });
    setSessionCookie(req, res, token);

    res.json({
      token,
      user: sanitizeUser(updated || user),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Login failed' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email address' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    const resendKey = process.env['RESEND_API_KEY']?.trim();
    const fromEmail = process.env['RESEND_FROM_EMAIL']?.trim() || 'SkillSwap <onboarding@resend.dev>';

    if (user && !user.isBlocked) {
      const code = createPasswordResetCode(normalizedEmail);
      if (resendKey) {
        try {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [normalizedEmail],
              subject: 'SkillSwap Password Reset Code',
              text: `Your SkillSwap password reset verification code is: ${code}\n\nThis code expires in 15 minutes. If you did not request a reset, you can ignore this message.`,
            }),
          });
        } catch (mailErr) {
          console.error('[SkillSwap Auth] Failed to send reset email:', mailErr);
        }
      } else {
        console.info(`[SkillSwap Auth] Password reset code generated for ${normalizedEmail}: ${code}`);
      }
    }

    res.json({
      ok: true,
      emailConfigured: Boolean(resendKey),
      message: 'If an account exists for that email, a 6-digit verification code has been sent.',
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Unable to process password reset request' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
      return;
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const check = verifyAndConsumeResetCode(normalizedEmail, parsed.data.code);
    if (!check.valid) {
      res.status(400).json({ error: check.reason || 'Invalid or expired reset code.' });
      return;
    }

    const user = await User.findOne({ email: normalizedEmail });
    if (!user || user.isBlocked) {
      res.status(400).json({ error: 'Unable to reset password for this account.' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await User.findByIdAndUpdate(String(user._id), { passwordHash });

    res.json({
      ok: true,
      message: 'Your password has been updated. Please sign in with your new password.',
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Password reset failed' });
  }
});

router.post('/logout', async (req: AuthenticatedRequest, res) => {
  if (req.headers.origin && !isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : (req.cookies?.skillswap_session as string | undefined);

    if (token) {
      try {
        const decoded = verifyToken(token);
        await User.findByIdAndUpdate(decoded.userId, { isOnline: false, lastSeen: new Date() });
      } catch {
        // Ignore expired token on logout
      }
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  } catch {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  }
});

router.get('/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : (req.cookies?.skillswap_session as string | undefined);

    if (!token) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.userId).select('-passwordHash');
    if (!user || user.isBlocked) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session unavailable' });
      return;
    }

    const freshToken = signAccessToken({
      userId: String(user._id),
      role: user.role === 'admin' ? 'admin' : 'student',
      email: String(user.email),
    });

    res.json({ token: freshToken, user: sanitizeUser(user) });
  } catch {
    clearSessionCookie(req, res);
    res.status(401).json({ error: 'Invalid or expired session' });
  }
});

export default router;
