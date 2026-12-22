import { Router } from 'express';
import { z } from 'zod';
import { Review, ExchangeRequest, User, Notification } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { emitToUser } from '../sockets/socketHandler.ts';
import {
  getHiddenDemoAccountIds,
  isHiddenDemoAccount,
  isHiddenDemoAccountId,
} from '../utils/hiddenDemoAccounts.ts';

const router = Router();

router.get('/user/:userId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const hiddenDemoIds = await getHiddenDemoAccountIds();
    if (isHiddenDemoAccountId(req.params.userId, hiddenDemoIds)) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }
    const reviews = (await Review.find({ reviewee: String(req.params.userId) })
      .populate('reviewer', 'name avatarUrl department regNo')
      .populate('exchangeRequest', 'offeredSkill requestedSkill')
      .sort({ createdAt: -1 }))
      .filter((review: { reviewer?: unknown }) =>
        !isHiddenDemoAccount(review.reviewer, hiddenDemoIds)
      );
    res.json({ reviews });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get('/mine', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const reviews = await Review.find({ reviewer: req.user!.userId }).select('exchangeRequest');
    const reviewedRequestIds = (Array.isArray(reviews) ? reviews : []).map((r) =>
      String(r.exchangeRequest)
    );
    res.json({ reviewedRequestIds });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const createReviewSchema = z.object({
  exchangeRequestId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(600).optional().default(''),
});

router.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const parsed = createReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review' });
      return;
    }

    const { exchangeRequestId, rating, comment } = parsed.data;
    const swap = await ExchangeRequest.findById(exchangeRequestId);
    if (!swap) {
      res.status(404).json({ error: 'Exchange request not found.' });
      return;
    }
    const hiddenDemoIds = await getHiddenDemoAccountIds();
    if (
      isHiddenDemoAccountId(swap.sender, hiddenDemoIds) ||
      isHiddenDemoAccountId(swap.receiver, hiddenDemoIds)
    ) {
      res.status(404).json({ error: 'Exchange request not found.' });
      return;
    }

    if (swap.status !== 'completed') {
      res.status(400).json({ error: 'You can only review a completed skill exchange.' });
      return;
    }

    const userId = req.user!.userId;
    const isSender = String(swap.sender) === userId;
    const isReceiver = String(swap.receiver) === userId;
    if (!isSender && !isReceiver) {
      res.status(403).json({ error: 'Not authorized to review this exchange.' });
      return;
    }

    const existing = await Review.findOne({
      exchangeRequest: exchangeRequestId,
      reviewer: userId,
    });
    if (existing) {
      res.status(409).json({ error: 'You have already submitted a review for this swap.' });
      return;
    }

    const revieweeId = isSender ? String(swap.receiver) : String(swap.sender);
    const created = await Review.create({
      reviewer: userId,
      reviewee: revieweeId,
      exchangeRequest: exchangeRequestId,
      rating,
      comment,
    });

    const allReviewsForReviewee = await Review.find({ reviewee: revieweeId }).select('rating');
    const list = Array.isArray(allReviewsForReviewee) ? allReviewsForReviewee : [];
    const ratingCount = list.length;
    const avgRating =
      ratingCount > 0
        ? Number((list.reduce((sum, r) => sum + Number(r.rating), 0) / ratingCount).toFixed(1))
        : rating;

    await User.findByIdAndUpdate(revieweeId, { avgRating, ratingCount });

    const populated = await Review.findById(String(created._id))
      .populate('reviewer', 'name avatarUrl department regNo')
      .populate('exchangeRequest', 'offeredSkill requestedSkill');

    const notif = await Notification.create({
      user: revieweeId,
      type: 'review',
      text: `${req.user!.name} left you a ${rating}-star review`,
      link: `/profile/${revieweeId}`,
      isRead: false,
    });
    emitToUser(revieweeId, 'notification:new', notif);

    res.status(201).json({ review: populated, avgRating, ratingCount });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
