import { presentSkill, skillCategory } from '../../shared/skills.ts';
import { Router } from 'express';
import { z } from 'zod';
import { User, Skill, ExchangeRequest, Review, Report, Story } from '../config/db.ts';
import { getGroqRuntimeSettings, saveGroqModelOverride } from '../config/runtimeSettings.ts';
import { requireAuth, requireAdmin, type AuthenticatedRequest } from '../middleware/auth.ts';
import { escapeRegex } from '../utils/sanitize.ts';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/groq-settings', async (_req: AuthenticatedRequest, res) => {
  try {
    res.json(await getGroqRuntimeSettings());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Unable to load Groq settings.' });
  }
});

router.put('/groq-settings', async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({ model: z.string().trim().max(120) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Groq model.' });
    return;
  }

  try {
    await saveGroqModelOverride(parsed.data.model);
    res.json(await getGroqRuntimeSettings());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message || 'Unable to save Groq settings.' });
  }
});

router.get('/stats', async (_req: AuthenticatedRequest, res) => {
  try {
    const [users, skills, requests, reviews, openReports, activeStories] = await Promise.all([
      User.find({}).select('-passwordHash').sort({ createdAt: -1 }),
      Skill.find({}).populate('owner', 'name regNo department').sort({ createdAt: -1 }),
      ExchangeRequest.find({})
        .populate('sender', 'name regNo')
        .populate('receiver', 'name regNo')
        .sort({ updatedAt: -1 }),
      Review.find({}),
      Report.countDocuments({ status: 'open' }),
      Story.countDocuments({ expiresAt: { $gt: new Date() } }),
    ]);

    const userList = Array.isArray(users) ? users : [];
    const skillList = Array.isArray(skills) ? skills : [];
    const reqList = Array.isArray(requests) ? requests : [];
    const revList = Array.isArray(reviews) ? reviews : [];

    const activeUsers = userList.filter((u) => u.isOnline && !u.isBlocked).length;
    const completedSwaps = reqList.filter((r) => r.status === 'completed').length;
    const avgRating =
      revList.length > 0
        ? Number((revList.reduce((acc, r) => acc + Number(r.rating), 0) / revList.length).toFixed(2))
        : 0;

    const categoryMap = new Map<string, number>();
    for (const sk of skillList) {
      const cat = skillCategory(String(sk.name), String(sk.category || 'Other'));
      categoryMap.set(cat, (categoryMap.get(cat) || 0) + 1);
    }

    const deptMap = new Map<string, number>();
    for (const u of userList.filter((x) => x.role === 'student')) {
      const dept = String(u.department || 'General');
      deptMap.set(dept, (deptMap.get(dept) || 0) + 1);
    }

    const statusBreakdown = ['pending', 'accepted', 'completed', 'rejected', 'cancelled'].map(
      (status) => ({
        status,
        count: reqList.filter((r) => r.status === status).length,
      })
    );

    const recentActivity = reqList.slice(0, 8).map((r) => ({
      _id: r._id,
      type: 'exchange',
      summary: `${(r.sender as Record<string, unknown>)?.name || 'Student'} ↔ ${(r.receiver as Record<string, unknown>)?.name || 'Student'} (${r.offeredSkill} / ${r.requestedSkill})`,
      status: r.status,
      updatedAt: r.updatedAt,
    }));

    res.json({
      kpis: {
        totalUsers: userList.filter((u) => u.role === 'student').length,
        activeUsers,
        totalSkills: skillList.length,
        totalExchanges: reqList.length,
        completedSwaps,
        avgRating,
        openReports,
        activeStories,
      },
      categories: Array.from(categoryMap.entries()).map(([name, count]) => ({ name, count })),
      departments: Array.from(deptMap.entries()).map(([name, count]) => ({ name, count })),
      statusBreakdown,
      recentActivity,
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/users', async (req: AuthenticatedRequest, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const query: Record<string, unknown> = {};
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      query.$or = [{ name: rx }, { email: rx }, { regNo: rx }, { department: rx }];
    }
    const users = await User.find(query).select('-passwordHash').sort({ createdAt: -1 });
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/users/:id/block', async (req: AuthenticatedRequest, res) => {
  try {
    const targetId = String(req.params.id);
    if (targetId === req.user!.userId) {
      res.status(400).json({ error: 'You cannot block your own admin account.' });
      return;
    }
    const user = await User.findById(targetId);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const updated = await User.findByIdAndUpdate(
      targetId,
      { isBlocked: !user.isBlocked, isOnline: false },
      { returnDocument: 'after' }
    ).select('-passwordHash');
    res.json({ user: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/skills', async (_req, res) => {
  try {
    const skills = await Skill.find({})
      .populate('owner', 'name email regNo department')
      .sort({ createdAt: -1 }).lean();
    res.json({ skills: skills.map(presentSkill) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/skills/:id', async (req, res) => {
  try {
    const deleted = await Skill.findByIdAndDelete(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Skill not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/reports', async (_req, res) => {
  try {
    const reports = await Report.find({})
      .populate('reporter', 'name email regNo')
      .populate('targetUser', 'name email regNo isBlocked')
      .populate('targetSkill', 'name category')
      .sort({ status: 1, createdAt: -1 });
    res.json({ reports });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/reports/:id', async (req, res) => {
  try {
    const status = req.body?.status === 'open' ? 'open' : 'resolved';
    const updated = await Report.findByIdAndUpdate(
      String(req.params.id),
      { status },
      { returnDocument: 'after' }
    )
      .populate('reporter', 'name email regNo')
      .populate('targetUser', 'name email regNo isBlocked')
      .populate('targetSkill', 'name category');

    if (!updated) {
      res.status(404).json({ error: 'Report not found.' });
      return;
    }
    res.json({ report: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
