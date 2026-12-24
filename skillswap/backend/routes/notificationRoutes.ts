import { Router } from 'express';
import { Notification } from '../config/db.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { isHiddenDemoText } from '../utils/hiddenDemoAccounts.ts';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const notifications = await Notification.find({ user: req.user!.userId })
      .sort({ createdAt: -1 })
      .limit(30);
    const list = (Array.isArray(notifications) ? notifications : []).filter(
      (notification) => !isHiddenDemoText(notification.text)
    );
    const unreadCount = list.filter((n) => !n.isRead).length;
    res.json({ notifications: list, unreadCount });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    await Notification.updateMany({ user: req.user!.userId, isRead: false }, { $set: { isRead: true } });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const notif = await Notification.findById(String(req.params.id));
    if (!notif || String(notif.user) !== req.user!.userId) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    const updated = await Notification.findByIdAndUpdate(
      String(req.params.id),
      { isRead: true },
      { returnDocument: 'after' }
    );
    res.json({ notification: updated });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
