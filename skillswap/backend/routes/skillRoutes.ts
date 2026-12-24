import { presentSkill, skillName, skillCategory } from '../../shared/skills.ts';
import { Router } from 'express';
import { z } from 'zod';
import { Skill, User } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { cleanStringArray, escapeRegex } from '../utils/sanitize.ts';
import { scoreSkillDoc } from '../utils/skillSearch.ts';

const router = Router();

const skillSchema = z.object({
  name: z.string().trim().min(2, 'Skill name must be at least 2 characters').max(80),
  category: z.string().trim().min(2).max(60),
  description: z.string().trim().max(500).optional().default(''),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced']).default('Intermediate'),
  type: z.enum(['teach', 'learn']),
  tags: z.array(z.string()).optional().default([]),
});

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const level = typeof req.query.level === 'string' ? req.query.level.trim() : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const owner = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));

    const query: Record<string, unknown> = {};
    // Old Java listings may have been stored as Soft Skills. Filter before paging.
    if (category && category !== 'All') {
      const java = /^java\b/i;
      if (category === 'Programming') query.$or = [{ category }, { name: java }];
      else {
        query.category = category;
        query.name = /^(?!java\b)/i;
      }
    }
    if (level && level !== 'All') query.level = level;
    if (type === 'teach' || type === 'learn') query.type = type;
    if (owner) query.owner = owner;

    const demoUsers = await User.find({
      $or: [
        { seedSource: 'json-demo' },
        { email: { $in: [
          'demo.student.one@example.test',
          'demo.student.two@example.test',
          'demo.student.three@example.test',
        ] } },
      ],
    }).select('_id');
    const demoOwnerIds = (Array.isArray(demoUsers) ? demoUsers : [])
      .map((demoUser: { _id?: unknown }) => demoUser._id)
      .filter((id: unknown) => id !== undefined && id !== null);
    if (demoOwnerIds.length > 0) {
      query.$and = [...((query.$and as Record<string, unknown>[] | undefined) || []), {
        owner: { $nin: demoOwnerIds },
      }];
    }

    if (q) {
      const candidates = await Skill.find(query)
        .populate('owner', 'name avatarUrl department regNo semester avgRating isOnline')
        .sort({ createdAt: -1 }).lean();

      const ranked = (Array.isArray(candidates) ? candidates : [])
        .map(presentSkill)
        .map((sk) => ({
          skill: sk,
          score: scoreSkillDoc(sk, q),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((item) => item.skill);

      const total = ranked.length;
      const start = (page - 1) * limit;
      const skills = ranked.slice(start, start + limit);

      res.json({
        skills,
        pagination: {
          page,
          limit,
          total,
          pages: Math.max(1, Math.ceil(total / limit)),
        },
      });
      return;
    }

    const [total, skills] = await Promise.all([
      Skill.countDocuments(query),
      Skill.find(query)
        .populate('owner', 'name avatarUrl department regNo semester avgRating isOnline')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit).lean(),
    ]);

    res.json({
      skills: skills.map(presentSkill),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = skillSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid skill data' });
      return;
    }

    const { category, description, level, type, tags } = parsed.data;
    const name = skillName(parsed.data.name);
    if (await Skill.findOne({ owner: req.user!.userId, type, name: new RegExp('^' + escapeRegex(name) + '$', 'i') })) {
      res.status(409).json({ error: 'You already listed this skill in this section.' });
      return;
    }
    const skill = await Skill.create({
      owner: req.user!.userId,
      name,
      category: skillCategory(name, category),
      description,
      level,
      type,
      tags: cleanStringArray(tags, 10),
    });

    const userField = type === 'teach' ? 'skillsToTeach' : 'skillsToLearn';
    await User.findByIdAndUpdate(req.user!.userId, {
      $addToSet: { [userField]: name },
    });

    const populated = await Skill.findById(String(skill._id)).populate(
      'owner',
      'name avatarUrl department regNo semester avgRating isOnline'
    );

    res.status(201).json({ skill: populated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.put('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await Skill.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }

    if (String(existing.owner) !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You can only edit your own skills.' });
      return;
    }

    const parsed = skillSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid skill updates' });
      return;
    }

    const updates: Record<string, unknown> = {};
    if (parsed.data.description !== undefined) updates.description = parsed.data.description;
    if (parsed.data.level !== undefined) updates.level = parsed.data.level;
    if (parsed.data.type !== undefined) updates.type = parsed.data.type;
    if (parsed.data.tags !== undefined) updates.tags = cleanStringArray(parsed.data.tags, 10);

    const prevName = String(existing.name || '');
    const prevType = existing.type === 'learn' ? 'learn' : 'teach';
    const nextName = skillName(parsed.data.name ?? prevName);
    const nextType =
      parsed.data.type !== undefined
        ? parsed.data.type
        : prevType;

    if (await Skill.findOne({
      _id: { $ne: existing._id }, owner: existing.owner, type: nextType,
      name: new RegExp('^' + escapeRegex(nextName) + '$', 'i'),
    })) {
      res.status(409).json({ error: 'You already listed this skill in this section.' });
      return;
    }
    updates.name = nextName;
    updates.category = skillCategory(nextName, parsed.data.category ?? existing.category);
    if (parsed.data.description === undefined && nextName !== prevName) {
      const old = String(existing.description || '');
      if (old === 'Teaching ' + prevName + ' through peer skill swaps.' || old === 'Looking for a peer mentor to learn ' + prevName + '.') {
        updates.description = old.replace(prevName, () => nextName);
      }
    }

    const updated = await Skill.findByIdAndUpdate(String(req.params.id), updates, { returnDocument: 'after' }).populate(
      'owner',
      'name avatarUrl department regNo semester avgRating isOnline'
    );

    if (prevName !== nextName || prevType !== nextType) {
      const ownerId = String(existing.owner);
      const remainingOld = await Skill.countDocuments({
        owner: ownerId,
        type: prevType,
        name: prevName,
      });
      if (remainingOld === 0) {
        const oldField = prevType === 'teach' ? 'skillsToTeach' : 'skillsToLearn';
        await User.findByIdAndUpdate(ownerId, { $pull: { [oldField]: prevName } });
      }
      const newField = nextType === 'teach' ? 'skillsToTeach' : 'skillsToLearn';
      await User.findByIdAndUpdate(ownerId, { $addToSet: { [newField]: nextName } });
    }

    res.json({ skill: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const existing = await Skill.findById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }

    if (String(existing.owner) !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You can only delete your own skills.' });
      return;
    }

    const ownerId = String(existing.owner);
    const skillName = String(existing.name || '');
    const skillType = existing.type === 'learn' ? 'learn' : 'teach';

    await Skill.findByIdAndDelete(String(req.params.id));

    const remainingSame = await Skill.countDocuments({
      owner: ownerId,
      type: skillType,
      name: skillName,
    });
    if (remainingSame === 0 && skillName) {
      const userField = skillType === 'teach' ? 'skillsToTeach' : 'skillsToLearn';
      await User.findByIdAndUpdate(ownerId, { $pull: { [userField]: skillName } });
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
