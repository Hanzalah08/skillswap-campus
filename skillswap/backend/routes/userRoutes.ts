import { duplicateRegistration, normalizeRegistration, registrationConflict, registrationPattern } from '../utils/registration.ts';
import { presentSkill } from '../../shared/skills.ts';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  User,
  Skill,
  Review,
  ExchangeRequest,
  Report,
  Notification,
  isMongoConnected,
} from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { safeDeleteUpload, uploadImage, validateMagicBytes } from '../middleware/upload.ts';
import { cleanStringArray } from '../utils/sanitize.ts';
import { normalizeSkillFields, normalizeUserFields } from '../utils/skillFields.ts';
import { inferSkillCategory, scoreFieldMatch } from '../utils/skillSearch.ts';
import { emitToUser } from '../sockets/socketHandler.ts';

const router = Router();
const avatarUpload = uploadImage.single('avatar');

export interface EarnedBadge {
  id: string;
  label: string;
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'neutral';
  description: string;
}

export function computeUserBadges(params: {
  completedSwaps: number;
  avgRating: number;
  ratingCount: number;
  skillsToTeachCount: number;
}): EarnedBadge[] {
  const badges: EarnedBadge[] = [];
  if (params.completedSwaps >= 1) {
    badges.push({
      id: 'verified_swapper',
      label: 'Verified Swapper',
      tone: 'success',
      description: 'Completed at least 1 peer skill exchange',
    });
  }
  if (params.completedSwaps >= 3) {
    badges.push({
      id: 'top_mentor',
      label: 'Campus Mentor',
      tone: 'primary',
      description: 'Completed 3+ peer skill sessions',
    });
  }
  if (params.avgRating >= 4.7 && params.ratingCount >= 1) {
    badges.push({
      id: 'five_star',
      label: 'Top Rated',
      tone: 'warning',
      description: 'Maintains 4.7+ peer review score',
    });
  }
  if (params.skillsToTeachCount >= 3) {
    badges.push({
      id: 'polyglot',
      label: 'Multi-Skill Guide',
      tone: 'primary',
      description: 'Teaches 3 or more campus skills',
    });
  }
  return badges;
}

router.get('/public-stats', async (_req, res) => {
  try {
    const [studentsCount, skillsCount, completedSwaps, users] = await Promise.all([
      User.countDocuments({ role: 'student', isBlocked: false }),
      Skill.countDocuments({}),
      ExchangeRequest.countDocuments({ status: 'completed' }),
      User.find({ role: 'student', ratingCount: { $gt: 0 } }).select('avgRating'),
    ]);

    const ratedUsers = Array.isArray(users) ? users : [];
    const avgRating =
      ratedUsers.length > 0
        ? Number(
            (
              ratedUsers.reduce((acc, u) => acc + (Number(u.avgRating) || 0), 0) /
              ratedUsers.length
            ).toFixed(1)
          )
        : null;

    res.json({
      studentsCount,
      skillsCount,
      completedSwaps,
      avgRating,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/leaderboard', requireAuth, async (_req: AuthenticatedRequest, res) => {
  try {
    const [students, completedRequests, teachSkills] = await Promise.all([
      User.find({ role: 'student', isBlocked: false }).select(
        'name avatarUrl department regNo semester avgRating ratingCount skillsToTeach isOnline'
      ),
      ExchangeRequest.find({ status: 'completed' }).select('sender receiver'),
      Skill.find({ type: 'teach' }).select('owner name'),
    ]);

    const swapCounts = new Map<string, number>();
    for (const r of Array.isArray(completedRequests) ? completedRequests : []) {
      const sId = String(r.sender);
      const rId = String(r.receiver);
      swapCounts.set(sId, (swapCounts.get(sId) || 0) + 1);
      swapCounts.set(rId, (swapCounts.get(rId) || 0) + 1);
    }

    const extraTeachByUser = new Map<string, Set<string>>();
    for (const sk of Array.isArray(teachSkills) ? teachSkills : []) {
      const uid = String(sk.owner);
      const clean = String(sk.name || '').trim().toLowerCase();
      if (!clean) continue;
      if (!extraTeachByUser.has(uid)) extraTeachByUser.set(uid, new Set());
      extraTeachByUser.get(uid)!.add(clean);
    }

    const ranked = (Array.isArray(students) ? students : [])
      .map((u) => {
        const uid = String(u._id);
        const completedSwaps = swapCounts.get(uid) || 0;
        const avgRating = Number(u.avgRating) || 0;
        const ratingCount = Number(u.ratingCount) || 0;
        const teachSet = new Set<string>(
          (Array.isArray(u.skillsToTeach) ? u.skillsToTeach : [])
            .map((s: unknown) => String(s).trim().toLowerCase())
            .filter(Boolean)
        );
        for (const extra of extraTeachByUser.get(uid) || []) {
          teachSet.add(extra);
        }
        const teachCount = teachSet.size;
        const score = completedSwaps * 25 + Math.round(avgRating * 10) + teachCount * 5;
        const badges = computeUserBadges({
          completedSwaps,
          avgRating,
          ratingCount,
          skillsToTeachCount: teachCount,
        });
        return {
          user: normalizeUserFields(u),
          completedSwaps,
          points: score,
          badges,
        };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 8);

    res.json({ leaderboard: ranked });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';

    const query: Record<string, unknown> = {
      role: 'student',
      isBlocked: false,
      seedSource: { $ne: 'json-demo' },
    };

    if (department && department !== 'All') {
      query.department = department;
    }

    const users = await User.find(query)
      .select('-passwordHash')
      .sort({ isOnline: -1, avgRating: -1 });

    if (!q) {
      res.json({
        users: (Array.isArray(users) ? users : []).map(normalizeUserFields),
      });
      return;
    }

    const scoredUsers = (Array.isArray(users) ? users : [])
      .map((u) => {
        const teachList = Array.isArray(u.skillsToTeach) ? u.skillsToTeach.map(String) : [];
        const learnList = Array.isArray(u.skillsToLearn) ? u.skillsToLearn.map(String) : [];
        let bestSkill = 0;
        for (const s of [...teachList, ...learnList]) {
          const score = scoreFieldMatch(q, s);
          if (score > bestSkill) bestSkill = score;
        }
        const nameScore = scoreFieldMatch(q, String(u.name || '')) * 0.95;
        const deptScore = q.length >= 2 ? scoreFieldMatch(q, String(u.department || '')) * 0.7 : 0;
        const regScore =
          q.length >= 2 && String(u.regNo || '').toLowerCase().includes(q.toLowerCase()) ? 85 : 0;
        return {
          user: normalizeUserFields(u),
          score: Math.max(bestSkill, nameScore, deptScore, regScore),
        };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.user);

    res.json({ users: scoredUsers });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  regNo: z.string().trim().max(30).optional(),
  department: z.string().trim().max(80).optional(),
  semester: z.coerce.number().int().min(1).max(12).optional(),
  bio: z.string().trim().max(600).optional(),
  allowCallsFrom: z.enum(['everyone', 'friends']).optional(),
  skillsToTeach: z.array(z.string()).optional(),
  skillsToLearn: z.array(z.string()).optional(),
  teachSkills: z.array(z.string()).optional(),
  learnSkills: z.array(z.string()).optional(),
  canTeach: z.array(z.string()).optional(),
  wantsToLearn: z.array(z.string()).optional(),
});

router.put('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields' });
      return;
    }

    const updates: Record<string, unknown> = {};
    const skillFields = normalizeSkillFields(parsed.data);
    const teachFieldsProvided =
      parsed.data.skillsToTeach !== undefined ||
      parsed.data.teachSkills !== undefined ||
      parsed.data.canTeach !== undefined;
    const learnFieldsProvided =
      parsed.data.skillsToLearn !== undefined ||
      parsed.data.learnSkills !== undefined ||
      parsed.data.wantsToLearn !== undefined;
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.regNo !== undefined) {
      const regNo = normalizeRegistration(parsed.data.regNo);
      const current = await User.findById(req.user!.userId).select('regNo');
      if (regNo !== normalizeRegistration(String(current?.regNo || ''))) {
        if (!regNo) {
          res.status(400).json({ error: 'Registration number is required.' });
          return;
        }
        const currentUser = await User.findById(req.user!.userId).select('department');
        const department = String(updates.department ?? currentUser?.department ?? '');
        if (await User.findOne({ department, regNo: registrationPattern(regNo), _id: { $ne: req.user!.userId } }).select('_id')) {
          res.status(409).json({ error: registrationConflict });
          return;
        }
        updates.regNo = regNo;
        updates.registrationClaimed = true;
      }
    }
    if (parsed.data.department !== undefined) updates.department = parsed.data.department;
    if (parsed.data.semester !== undefined) updates.semester = parsed.data.semester;
    if (parsed.data.bio !== undefined) updates.bio = parsed.data.bio;
    if (parsed.data.allowCallsFrom !== undefined) updates.allowCallsFrom = parsed.data.allowCallsFrom;
    if (teachFieldsProvided) {
      updates.skillsToTeach = cleanStringArray(skillFields.skillsToTeach);
    }
    if (learnFieldsProvided) {
      updates.skillsToLearn = cleanStringArray(skillFields.skillsToLearn);
    }

    const updated = await User.findByIdAndUpdate(req.user!.userId, updates, { returnDocument: 'after' }).select(
      '-passwordHash'
    );

    if (teachFieldsProvided || learnFieldsProvided) {
      const existingSkills = await Skill.find({ owner: req.user!.userId });
      const existingList = Array.isArray(existingSkills) ? existingSkills : [];

      const syncType = async (skillType: 'teach' | 'learn', nextNames: string[] | undefined) => {
        if (nextNames === undefined) return;
        const nextLower = new Set(nextNames.map((n) => n.toLowerCase()));
        const existingOfType = existingList.filter((sk) => sk.type === skillType);
        const existingLower = new Set(
          existingOfType.map((sk) => String(sk.name || '').trim().toLowerCase())
        );

        for (const sk of existingOfType) {
          const skNameLower = String(sk.name || '').trim().toLowerCase();
          if (!nextLower.has(skNameLower)) {
            await Skill.findByIdAndDelete(String(sk._id));
          }
        }
        for (const name of nextNames) {
          if (!existingLower.has(name.toLowerCase())) {
            await Skill.create({
              owner: req.user!.userId,
              name,
              category: inferSkillCategory(name),
              description:
                skillType === 'teach'
                  ? `Teaching ${name} through peer skill swaps.`
                  : `Looking for a peer mentor to learn ${name}.`,
              level: skillType === 'teach' ? 'Intermediate' : 'Beginner',
              type: skillType,
              tags: [],
            });
          }
        }
      };

      await Promise.all([
        syncType('teach', updates.skillsToTeach as string[] | undefined),
        syncType('learn', updates.skillsToLearn as string[] | undefined),
      ]);
    }

    res.json({ user: updated ? normalizeUserFields(updated) : updated });
  } catch (err) {
    if (duplicateRegistration(err)) {
      res.status(409).json({ error: registrationConflict });
      return;
    }
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post(
  '/me/avatar',
  requireAuth,
  (req, res, next) => {
    avatarUpload(req, res, (err) => {
      if (!err) {
        next();
        return;
      }
      const tooLarge = (err as NodeJS.ErrnoException).code === 'LIMIT_FILE_SIZE';
      res.status(tooLarge ? 413 : 400).json({
        error: tooLarge
          ? 'Profile image must be 5 MB or smaller.'
          : err.message || 'The profile image could not be uploaded.',
      });
    });
  },
  async (req: AuthenticatedRequest, res) => {
    let avatarPersisted = false;
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image file to upload.' });
        return;
      }
      if (!validateMagicBytes(req.file.path, 'image')) {
        safeDeleteUpload(`/uploads/${req.file.filename}`);
        res.status(400).json({
          error: 'Invalid image signature. Please upload a real JPEG, PNG, WebP, or GIF.',
        });
        return;
      }

      const previous = await User.findById(req.user!.userId).select('avatarUrl');
      const avatarUrl = `/uploads/${req.file.filename}`;
      const updated = await User.findByIdAndUpdate(
        req.user!.userId,
        { avatarUrl },
        { returnDocument: 'after' }
      ).select('-passwordHash');
      if (!updated) {
        safeDeleteUpload(avatarUrl);
        res.status(404).json({ error: 'Your account could not be found.' });
        return;
      }
      avatarPersisted = true;
      const user = normalizeUserFields(updated);

      if (previous?.avatarUrl && previous.avatarUrl !== avatarUrl) {
        safeDeleteUpload(String(previous.avatarUrl));
      }

      res.json({ user, avatarUrl });
    } catch (err) {
      if (req.file && !avatarPersisted) {
        safeDeleteUpload(`/uploads/${req.file.filename}`);
      }
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

const reportSchema = z.object({
  targetUserId: z.string().min(1),
  targetSkillId: z.string().optional(),
  reason: z.string().trim().min(5, 'Please describe the reason (min 5 chars)').max(500),
});

router.post('/report', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid report' });
      return;
    }

    const report = await Report.create({
      reporter: req.user!.userId,
      targetUser: parsed.data.targetUserId,
      targetSkill: parsed.data.targetSkillId || null,
      reason: parsed.data.reason,
      status: 'open',
    });

    const admins = await User.find({ role: 'admin' }).select('_id');
    for (const adm of Array.isArray(admins) ? admins : []) {
      const notif = await Notification.create({
        user: String(adm._id),
        type: 'system',
        text: `New moderation report submitted by ${req.user!.name}`,
        link: '/admin',
        isRead: false,
      });
      emitToUser(String(adm._id), 'notification:new', notif);
    }

    res.status(201).json({ report });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

async function buildProfileResponse(profile: {
  regNo?: string;
  _id: unknown;
  skillsToTeach?: unknown;
  avgRating?: unknown;
  ratingCount?: unknown;
}, viewerId: string) {
  const profileId = String(profile._id);
  const [skills, reviews, completedCount] = await Promise.all([
    Skill.find({ owner: profileId }).sort({ createdAt: -1 }).lean(),
    Review.find({ reviewee: profileId })
      .populate('reviewer', 'name avatarUrl department regNo')
      .sort({ createdAt: -1 }),
    ExchangeRequest.countDocuments({
      status: 'completed',
      $or: [{ sender: profileId }, { receiver: profileId }],
    }),
  ]);
  const badges = computeUserBadges({
    completedSwaps: completedCount,
    avgRating: Number(profile.avgRating) || 0,
    ratingCount: Number(profile.ratingCount) || 0,
    skillsToTeachCount: Array.isArray(profile.skillsToTeach) ? profile.skillsToTeach.length : 0,
  });

  return {
    user: normalizeUserFields(profile),
    registrationConflict: viewerId === profileId && Boolean(profile.regNo) &&
      Boolean(await User.findOne({ department: profile.department, regNo: registrationPattern(profile.regNo!), _id: { $ne: profileId } }).select('_id')),
    skills: skills.map(presentSkill),
    reviews,
    completedSwapsCount: completedCount,
    badges,
  };
}

async function findProfileByIdentifier(identifier: string) {
  const normalized = identifier.trim();
  if (mongoose.Types.ObjectId.isValid(normalized)) {
    const byObjectId = await User.findById(normalized).select('-passwordHash');
    if (byObjectId) return byObjectId;
  }
  if (isMongoConnected()) {
    const byCustomId = await User.collection.findOne(
      { id: normalized },
      { projection: { passwordHash: 0 } }
    );
    if (byCustomId) return byCustomId;
  } else {
    const byId = await User.findOne({ id: normalized }).select('-passwordHash');
    if (byId) return byId;
  }
  const byEmail = await User.findOne({ email: normalized.toLowerCase() }).select('-passwordHash');
  if (byEmail) return byEmail;
  const matches = await User.find({ regNo: registrationPattern(normalized) }).select('-passwordHash').limit(2);
  return matches.length === 1 ? matches[0] : null;
}

router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile =
      (await findProfileByIdentifier(req.user!.userId)) ||
      (await findProfileByIdentifier(req.user!.email)) ||
      (req.user!.regNo ? await findProfileByIdentifier(req.user!.regNo) : null);
    if (!profile) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json(await buildProfileResponse(profile, req.user!.userId));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const profile = await findProfileByIdentifier(String(req.params.id));
    if (!profile) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    res.json(await buildProfileResponse(profile, req.user!.userId));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
