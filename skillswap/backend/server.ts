import 'dotenv/config';
import http from 'http';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';

import { connectDB, Skill, User } from './config/db.ts';
import { seedDatabase } from './seed/seedData.ts';
import { removeJsonDemoStudents } from './seed/removeJsonDemoStudents.ts';
import { inferSkillCategory } from './utils/skillSearch.ts';
import { initSocketIO } from './sockets/socketHandler.ts';
import { UPLOADS_DIR } from './middleware/upload.ts';

import authRoutes from './routes/authRoutes.ts';
import { oauthApiRouter, oauthCallbackRouter } from './routes/oauthRoutes.ts';
import userRoutes from './routes/userRoutes.ts';
import skillRoutes from './routes/skillRoutes.ts';
import matchRoutes from './routes/matchRoutes.ts';
import requestRoutes from './routes/requestRoutes.ts';
import friendRoutes from './routes/friendRoutes.ts';
import chatRoutes from './routes/chatRoutes.ts';
import reviewRoutes from './routes/reviewRoutes.ts';
import storyRoutes from './routes/storyRoutes.ts';
import notificationRoutes from './routes/notificationRoutes.ts';
import aiRoutes from './routes/aiRoutes.ts';
import adminRoutes from './routes/adminRoutes.ts';

const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  initSocketIO(server);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const allowed =
          origin.includes('localhost') ||
          origin.includes('127.0.0.1') ||
          origin.endsWith('.run.app') ||
          (process.env.APP_URL && origin === process.env.APP_URL);
        callback(null, Boolean(allowed));
      },
      credentials: true,
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again shortly.' },
  });
  app.use('/api', apiLimiter);

  const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'AI rate limit reached. Please wait a minute and retry.' },
  });
  app.use('/api/ai', aiLimiter);

  app.use('/uploads', express.static(UPLOADS_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'SkillSwap API' });
  });

  const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many password reset attempts. Please try again later.' },
  });
  app.use('/api/auth/forgot-password', passwordResetLimiter);
  app.use('/api/auth/reset-password', passwordResetLimiter);

  app.use('/api/auth/oauth', oauthApiRouter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/skills', skillRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/requests', requestRoutes);
  app.use('/api/friends', friendRoutes);
  app.use('/api', chatRoutes);
  app.use('/api/reviews', reviewRoutes);
  app.use('/api/stories', storyRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/admin', adminRoutes);

  app.use('/auth', oauthCallbackRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[SkillSwap Server Error]', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  await connectDB();
  if (process.env.SEED_CAMPUS_DEMO_DATA === 'true') {
    const seedResult = await seedDatabase(false);
    if (seedResult.seeded) {
      console.log('[SkillSwap Seed] Initialized campus demo dataset:', seedResult.counts);
    }
  }
  const removedJsonDemos = await removeJsonDemoStudents();
  if (removedJsonDemos > 0) {
    console.log(`[SkillSwap Seed] Removed ${removedJsonDemos} JSON demo student(s) and related records.`);
  }
  try {
    const existingSkills = await Skill.find({});
    for (const skill of Array.isArray(existingSkills) ? existingSkills : []) {
      const category = inferSkillCategory(String(skill.name || ''));
      if (String(skill.category || '') !== category) {
        await Skill.findByIdAndUpdate(String(skill._id), { category });
      }
    }

    const allStudents = await User.find({ role: 'student' }).select('_id skillsToTeach skillsToLearn');
    for (const st of Array.isArray(allStudents) ? allStudents : []) {
      const uid = String(st._id);
      const existingCount = await Skill.countDocuments({ owner: uid });
      if (existingCount === 0) {
        const teachList = Array.isArray(st.skillsToTeach) ? st.skillsToTeach : [];
        const learnList = Array.isArray(st.skillsToLearn) ? st.skillsToLearn : [];
        const toInsert = [
          ...teachList.map((s: unknown) => {
            const name = String(s).trim();
            return {
              owner: uid,
              name,
              category: inferSkillCategory(name),
              description: `Teaching ${name} through peer skill swaps.`,
              level: 'Intermediate',
              type: 'teach',
              tags: [],
            };
          }),
          ...learnList.map((s: unknown) => {
            const name = String(s).trim();
            return {
              owner: uid,
              name,
              category: inferSkillCategory(name),
              description: `Looking for a peer mentor to learn ${name}.`,
              level: 'Beginner',
              type: 'learn',
              tags: [],
            };
          }),
        ].filter((item) => item.name.length >= 2);
        if (toInsert.length > 0) {
          await Skill.create(toInsert);
        }
      }
    }
  } catch (syncErr) {
    console.error('[SkillSwap Sync] Failed to sync profile skills:', syncErr);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[SkillSwap] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[SkillSwap] Fatal startup error:', err);
  process.exit(1);
});
