import { Router } from 'express';
import mongoose from 'mongoose';
import { FriendRequest, Story, User } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { uploadImage } from '../middleware/upload.ts';
import { broadcastEvent } from '../sockets/socketHandler.ts';
import { hasDisplayName } from '../utils/skillFields.ts';

const router = Router();

function toId(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) {
    const nestedId = (value as { _id?: unknown })._id;
    if (nestedId !== undefined && nestedId !== value) return toId(nestedId);
  }
  return String(value ?? '');
}

function uniqueOtherViewerIds(story: { author?: unknown; viewers?: unknown }): string[] {
  const authorId = toId(story.author);
  const viewers = Array.isArray(story.viewers) ? story.viewers.map(toId) : [];
  return Array.from(new Set(viewers)).filter((viewerId) => viewerId && viewerId !== authorId);
}

async function getAcceptedFriendIds(userId: string): Promise<string[]> {
  const friendships = await FriendRequest.find({
    status: 'accepted',
    $or: [{ sender: userId }, { receiver: userId }],
  });
  return Array.from(
    new Set(
      (Array.isArray(friendships) ? friendships : [])
        .map((friendship) =>
          toId(friendship.sender) === userId
            ? toId(friendship.receiver)
            : toId(friendship.sender)
        )
        .filter((friendId) => friendId && friendId !== userId)
    )
  );
}

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const now = new Date();
    const userId = req.user!.userId;
    const friendIds = await getAcceptedFriendIds(userId);
    const stories = await Story.find({
      author: { $in: [userId, ...friendIds] },
      expiresAt: { $gt: now },
    })
      .populate('author', 'name fullName displayName firstName lastName avatarUrl department regNo')
      .sort({ createdAt: -1 });

    const formatted: Array<
      Record<string, unknown> & { hasViewed: boolean; viewCount: number }
    > = (Array.isArray(stories) ? stories : [])
      .filter((s) => {
        const author = s.author as { _id?: unknown } | null;
        return (
          Boolean(author) &&
          mongoose.Types.ObjectId.isValid(String(author?._id ?? '')) &&
          hasDisplayName(author)
        );
      })
      .map((s) => {
        const story =
          typeof s.toObject === 'function'
            ? (s.toObject() as Record<string, unknown>)
            : (s as Record<string, unknown>);
        const authorId = toId(story.author);
        const viewers = uniqueOtherViewerIds(story);
        return {
          ...story,
          hasViewed: authorId === userId || viewers.includes(userId),
          viewCount: viewers.length,
        };
      });

    const storiesByOwner = new Map<string, typeof formatted>();
    for (const story of formatted) {
      const ownerId = toId(story.author);
      if (!storiesByOwner.has(ownerId)) storiesByOwner.set(ownerId, []);
      storiesByOwner.get(ownerId)!.push(story);
    }

    const ownerIds = Array.from(storiesByOwner.keys()).sort((a, b) => {
      if (a === userId) return -1;
      if (b === userId) return 1;
      const aCreatedAt = new Date(String(storiesByOwner.get(a)?.[0]?.createdAt ?? '')).getTime();
      const bCreatedAt = new Date(String(storiesByOwner.get(b)?.[0]?.createdAt ?? '')).getTime();
      return bCreatedAt - aCreatedAt;
    });

    res.json({ stories: ownerIds.flatMap((ownerId) => storiesByOwner.get(ownerId) ?? []) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', requireAuth, uploadImage.single('image'), async (req: AuthenticatedRequest, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim().slice(0, 280) : '';
    const bgTheme = typeof req.body.bgTheme === 'string' ? req.body.bgTheme.trim() : 'indigo';
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : '';

    if (!text && !imageUrl) {
      res.status(400).json({ error: 'Please write a story update or attach an image.' });
      return;
    }

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const created = await Story.create({
      author: req.user!.userId,
      text,
      imageUrl,
      bgTheme: ['indigo', 'emerald', 'violet', 'amber', 'slate'].includes(bgTheme)
        ? bgTheme
        : 'indigo',
      expiresAt,
      viewers: [],
    });

    const populated = await Story.findById(String(created._id)).populate(
      'author',
      'name fullName displayName firstName lastName avatarUrl department regNo'
    );

    broadcastEvent('story:new', populated);

    res.status(201).json({ story: populated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/:id/view', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const story = await Story.findById(String(req.params.id));
    const expiresAt = new Date(String(story?.expiresAt ?? '')).getTime();
    if (!story || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Story not found or expired.' });
      return;
    }

    const userId = req.user!.userId;
    const ownerId = toId(story.author);
    if (ownerId !== userId) {
      const friendIds = await getAcceptedFriendIds(userId);
      if (!friendIds.includes(ownerId)) {
        res.status(404).json({ error: 'Story not found or expired.' });
        return;
      }

      const updated = await Story.findByIdAndUpdate(
        String(req.params.id),
        { $addToSet: { viewers: userId } },
        { returnDocument: 'after' }
      );
      if (!updated) {
        res.status(404).json({ error: 'Story not found or expired.' });
        return;
      }
      res.json({ ok: true, viewCount: uniqueOtherViewerIds(updated).length });
      return;
    }

    res.json({ ok: true, viewCount: uniqueOtherViewerIds(story).length });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/:id/viewers', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const story = await Story.findById(String(req.params.id));
    const expiresAt = new Date(String(story?.expiresAt ?? '')).getTime();
    if (!story || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      res.status(404).json({ error: 'Story not found or expired.' });
      return;
    }

    if (toId(story.author) !== req.user!.userId) {
      res.status(403).json({ error: 'Only the story owner can view its viewers.' });
      return;
    }

    const viewerIds = uniqueOtherViewerIds(story);
    const users = await User.find({ _id: { $in: viewerIds } }).select('name avatarUrl');
    res.json({
      viewCount: viewerIds.length,
      viewers: (Array.isArray(users) ? users : []).map((viewer) => ({
        _id: String(viewer._id),
        name: String(viewer.name ?? 'Student'),
        avatarUrl: String(viewer.avatarUrl ?? ''),
      })),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const story = await Story.findById(String(req.params.id));
    if (!story) {
      res.status(404).json({ error: 'Story not found.' });
      return;
    }
    if (String(story.author) !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You can only delete your own stories.' });
      return;
    }
    await Story.findByIdAndDelete(String(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
