import { uniqueSkills } from '../../shared/skills.ts';
import { Router } from 'express';
import mongoose from 'mongoose';
import { User, Skill, ExchangeRequest, Review } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { hasDisplayName, normalizeUserFields } from '../utils/skillFields.ts';
import { scoreFieldMatch, skillsMatch } from '../utils/skillSearch.ts';

const router = Router();

function toRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {};
  const document = value as { toObject?: () => unknown };
  if (typeof document.toObject === 'function') {
    const plain = document.toObject();
    if (plain && typeof plain === 'object') return plain as Record<string, unknown>;
  }
  return value as Record<string, unknown>;
}

function toId(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) {
    const nestedId = (value as { _id?: unknown })._id;
    if (nestedId !== undefined && nestedId !== value) return toId(nestedId);
  }
  return String(value ?? '');
}

function toStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item ?? '').trim()).filter(Boolean)
    : [];
}

export function computeBalancedMatchScore(
  learnMatches: number,
  learnTotal: number,
  teachMatches: number,
  teachTotal: number,
  sameDept: boolean
): { score: number; isPerfectSwap: boolean } {
  const sanitize = (n: number): number =>
    Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
  const lm = sanitize(learnMatches);
  const lt = sanitize(learnTotal);
  const tm = sanitize(teachMatches);
  const tt = sanitize(teachTotal);
  const overlaps = lm + tm;
  const ratio = (matches: number, total: number): number =>
    total > 0 ? Math.min(1, Math.max(0, matches / total)) : 0;
  const ratioScore = Math.round(((ratio(lm, lt) + ratio(tm, tt)) / 2) * 100);
  const depthBonus = Math.min(15, overlaps * 3);
  const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, value));

  if (overlaps === 0) {
    return { score: sameDept ? 28 : 15, isPerfectSwap: false };
  }
  if (lm > 0 && tm > 0) {
    return {
      score: clamp(Math.round(55 + ratioScore * 0.3 + depthBonus), 55, 99),
      isPerfectSwap: true,
    };
  }
  return {
    score: clamp(Math.round(30 + ratioScore * 0.4 + depthBonus), 30, 79),
    isPerfectSwap: false,
  };
}

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const department = typeof req.query.department === 'string' ? req.query.department.trim() : '';
    const currentUserId = req.user!.userId;

    const me = await User.findById(currentUserId).select('-passwordHash');
    if (!me) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const [allOthers, allSkills, completedSwaps, submittedReviews] = await Promise.all([
      User.find({
        _id: { $ne: currentUserId },
        role: 'student',
        isBlocked: false,
        seedSource: { $ne: 'json-demo' },
      }).select('-passwordHash'),
      Skill.find({}),
      ExchangeRequest.find({
        status: 'completed',
        $or: [{ sender: currentUserId }, { receiver: currentUserId }],
      }).select('sender receiver'),
      Review.find({ reviewer: currentUserId }).select('exchangeRequest'),
    ]);

    const myData = toRecord(me);
    const skillsByOwner = new Map<string, { teach: string[]; learn: string[] }>();
    for (const sk of Array.isArray(allSkills) ? allSkills : []) {
      const ownerId = toId(sk?.owner);
      const skillName = String(sk?.name ?? '').trim();
      if (!ownerId || !skillName) continue;
      if (!skillsByOwner.has(ownerId)) {
        skillsByOwner.set(ownerId, { teach: [], learn: [] });
      }
      const entry = skillsByOwner.get(ownerId)!;
      if (sk.type === 'teach') entry.teach.push(skillName);
      else if (sk.type === 'learn') entry.learn.push(skillName);
    }

    const myExtra = skillsByOwner.get(currentUserId) || { teach: [], learn: [] };
    const myTeach = uniqueSkills([...toStringList(myData.skillsToTeach), ...myExtra.teach]);
    const myLearn = uniqueSkills([...toStringList(myData.skillsToLearn), ...myExtra.learn]);
    const reviewedRequestIds = new Set(
      (Array.isArray(submittedReviews) ? submittedReviews : []).map((review) =>
        toId(review?.exchangeRequest)
      )
    );

    const matches = (Array.isArray(allOthers) ? allOthers : [])
      .filter((other) => {
        const otherData = toRecord(other);
        const email = String(otherData.email ?? '').toLowerCase();
        if (otherData.seedSource === 'json-demo' || email.startsWith('demo.student.')) {
          return false;
        }
        if (department && department !== 'All' && otherData.department !== department) {
          return false;
        }
        const peerId = toId(otherData._id || otherData.id);
        return mongoose.Types.ObjectId.isValid(peerId) && hasDisplayName(otherData);
      })
      .map((other) => {
        const otherData = toRecord(other);
        const oid = toId(otherData._id || otherData.id);
        const otherExtra = skillsByOwner.get(oid) || { teach: [], learn: [] };
        const theirTeach = uniqueSkills([...toStringList(otherData.skillsToTeach), ...otherExtra.teach]);
        const theirLearn = uniqueSkills([...toStringList(otherData.skillsToLearn), ...otherExtra.learn]);

        const learnMatches = myLearn.filter((ml) => theirTeach.some((s) => skillsMatch(s, ml)));
        const teachMatches = theirLearn.filter((tl) => myTeach.some((s) => skillsMatch(s, tl)));
        const iCanLearn = theirTeach.filter((s) => myLearn.some((ml) => skillsMatch(s, ml)));
        const iCanTeach = myTeach.filter((s) => theirLearn.some((tl) => skillsMatch(s, tl)));
        const { score: matchScore, isPerfectSwap } = computeBalancedMatchScore(
          learnMatches.length,
          myLearn.length,
          teachMatches.length,
          theirLearn.length,
          otherData.department === myData.department
        );
        const regNo = String(otherData.regNo ?? '');
        const rating = Number(otherData.avgRating) || 0;
        const reviewCount = Number(otherData.ratingCount) || 0;
        const peerCompletedSwaps = (Array.isArray(completedSwaps) ? completedSwaps : []).filter(
          (swap) =>
            (toId(swap?.sender) === currentUserId && toId(swap?.receiver) === oid) ||
            (toId(swap?.receiver) === currentUserId && toId(swap?.sender) === oid)
        );
        const reviewableSwap = peerCompletedSwaps.find(
          (swap) => !reviewedRequestIds.has(toId(swap?._id))
        );
        const reviewRequestId = reviewableSwap ? toId(reviewableSwap._id) : null;
        const user = normalizeUserFields({
          ...otherData,
          _id: oid,
          id: oid,
          regNo,
          department: String(otherData.department ?? ''),
          avgRating: rating,
          ratingCount: reviewCount,
          skillsToTeach: theirTeach,
          skillsToLearn: theirLearn,
        });
        const peerName = user.name;

        return {
          id: oid,
          _id: oid,
          name: peerName,
          fullName: peerName,
          regNo,
          department: user.department,
          semester: user.semester,
          rating,
          reviewCount,
          canTeach: theirTeach,
          wantsToLearn: theirLearn,
          teachSkills: theirTeach,
          learnSkills: theirLearn,
          skillsToTeach: theirTeach,
          skillsToLearn: theirLearn,
          user,
          matchScore,
          isPerfectSwap,
          iCanLearn,
          iCanTeach,
          reviewRequestId,
          hasRatedPeer: peerCompletedSwaps.length > 0 && reviewRequestId === null,
        };
      })
      .filter((match) => Boolean(match.id))
      .filter((match) => mongoose.Types.ObjectId.isValid(match.id))
      .map((m) => {
        if (!q) return { item: m, searchScore: 0 };
        const skillFields = [...m.canTeach, ...m.wantsToLearn];
        let bestSkill = 0;
        for (const sf of skillFields) {
          const s = scoreFieldMatch(q, String(sf));
          if (s > bestSkill) bestSkill = s;
        }
        const nameScore = scoreFieldMatch(q, m.name) * 0.9;
        const deptScore = q.length >= 2 ? scoreFieldMatch(q, m.department) * 0.7 : 0;
        const regScore =
          q.length >= 2 && m.regNo.toLowerCase().includes(q.toLowerCase()) ? 85 : 0;
        const searchScore = Math.max(bestSkill, nameScore, deptScore, regScore);
        return { item: m, searchScore };
      })
      .filter((entry) => (!q ? true : entry.searchScore > 0))
      .sort((a, b) => {
        if (q && b.searchScore !== a.searchScore) return b.searchScore - a.searchScore;
        if (a.item.isPerfectSwap !== b.item.isPerfectSwap) return a.item.isPerfectSwap ? -1 : 1;
        return b.item.matchScore - a.item.matchScore;
      })
      .map((entry) => entry.item);

    res.json({ matches });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
