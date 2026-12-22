import { Router } from 'express';
import { z } from 'zod';
import { User } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  recommendSkills,
  explainPartnerMatch,
  generateLearningRoadmap,
  chatAssistant,
  generateProfileBio,
  AiServiceError,
} from '../services/aiService.ts';

const router = Router();

function sendAiError(res: { status: (code: number) => { json: (body: unknown) => void } }, err: unknown) {
  if (err instanceof AiServiceError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  res.status(500).json({ error: (err as Error).message || 'AI request failed' });
}

router.post('/recommend', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = await User.findById(req.user!.userId).select('-passwordHash');
    if (!me) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const recommendations = await recommendSkills({
      name: String(me.name),
      department: String(me.department || 'Software Engineering'),
      semester: Number(me.semester || 4),
      skillsToTeach: Array.isArray(me.skillsToTeach) ? me.skillsToTeach : [],
      skillsToLearn: Array.isArray(me.skillsToLearn) ? me.skillsToLearn : [],
    });
    res.json({ recommendations });
  } catch (err) {
    sendAiError(res, err);
  }
});

const explainSchema = z.object({
  partnerId: z.string().min(1),
  score: z.number().optional().default(80),
  iCanLearn: z.array(z.string()).optional().default([]),
  iCanTeach: z.array(z.string()).optional().default([]),
});

router.post('/match-explain', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = explainSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid match explain payload' });
      return;
    }
    const [me, partner] = await Promise.all([
      User.findById(req.user!.userId).select('-passwordHash'),
      User.findById(parsed.data.partnerId).select('-passwordHash'),
    ]);
    if (!me || !partner) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    const explanation = await explainPartnerMatch(
      {
        name: String(me.name),
        department: String(me.department || 'Software Engineering'),
        semester: Number(me.semester || 4),
        skillsToTeach: me.skillsToTeach || [],
        skillsToLearn: me.skillsToLearn || [],
      },
      {
        name: String(partner.name),
        department: String(partner.department || 'Software Engineering'),
        semester: Number(partner.semester || 4),
        skillsToTeach: partner.skillsToTeach || [],
        skillsToLearn: partner.skillsToLearn || [],
      },
      {
        iCanLearn: parsed.data.iCanLearn,
        iCanTeach: parsed.data.iCanTeach,
        score: parsed.data.score,
      }
    );

    res.json({ explanation });
  } catch (err) {
    sendAiError(res, err);
  }
});

const roadmapSchema = z.object({
  skillName: z.string().trim().min(2).max(80),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced']).optional().default('Beginner'),
  weeks: z.coerce.number().int().min(2).max(8).optional().default(4),
});

router.post('/roadmap', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = roadmapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid roadmap inputs' });
      return;
    }
    const roadmap = await generateLearningRoadmap(
      parsed.data.skillName,
      parsed.data.level,
      parsed.data.weeks
    );
    res.json({ roadmap });
  } catch (err) {
    sendAiError(res, err);
  }
});

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().trim().min(1).max(2000),
      })
    )
    .min(1),
});

router.post('/chat', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid message.' });
      return;
    }
    const me = await User.findById(req.user!.userId).select('-passwordHash');
    if (!me) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const reply = await chatAssistant(parsed.data.messages, {
      name: String(me.name),
      department: String(me.department || 'Software Engineering'),
      semester: Number(me.semester || 4),
      skillsToTeach: me.skillsToTeach || [],
      skillsToLearn: me.skillsToLearn || [],
    });
    res.json({ reply });
  } catch (err) {
    sendAiError(res, err);
  }
});

router.post('/bio', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = await User.findById(req.user!.userId).select('-passwordHash');
    if (!me) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const customTeach = Array.isArray(req.body?.skillsToTeach) ? req.body.skillsToTeach : me.skillsToTeach;
    const customLearn = Array.isArray(req.body?.skillsToLearn) ? req.body.skillsToLearn : me.skillsToLearn;
    const bio = await generateProfileBio({
      name: String(me.name),
      department: String(me.department || 'Software Engineering'),
      semester: Number(me.semester || 4),
      skillsToTeach: customTeach || [],
      skillsToLearn: customLearn || [],
    });
    res.json({ bio });
  } catch (err) {
    sendAiError(res, err);
  }
});

export default router;
