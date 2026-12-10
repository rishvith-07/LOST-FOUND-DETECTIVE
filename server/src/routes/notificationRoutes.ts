import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const notificationRouter = Router();

notificationRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const offset = (page - 1) * limit;

    const rowsRes = await db.query(
      `SELECT * FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [req.user!.userId, limit, offset]
    );

    const unreadRes = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM notifications WHERE user_id = $1 AND is_read = FALSE',
      [req.user!.userId]
    );

    res.json({
      success: true,
      data: {
        notifications: rowsRes.rows.map((n) => ({
          id: n.id,
          type: n.type,
          title: n.title,
          message: n.message,
          relatedEntityType: n.related_entity_type,
          relatedEntityId: n.related_entity_id,
          isRead: n.is_read,
          readAt: n.read_at,
          deliveryChannel: n.delivery_channel,
          deliveryStatus: n.delivery_status,
          createdAt: n.created_at,
        })),
        unreadCount: Number(unreadRes.rows[0]?.count || 0),
      },
    });
  })
);

notificationRouter.put(
  '/read-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    await db.query(
      'UPDATE notifications SET is_read = TRUE, read_at = NOW(), updated_at = NOW() WHERE user_id = $1 AND is_read = FALSE',
      [req.user!.userId]
    );
    res.json({ success: true, message: 'All notifications marked as read.' });
  })
);

notificationRouter.put(
  '/:id/read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const updated = await db.query(
      `UPDATE notifications
       SET is_read = TRUE, read_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [req.params.id, req.user!.userId]
    );
    if (updated.rows.length === 0) {
      throw new AppError('Notification not found.', 404, 'NOT_FOUND');
    }
    res.json({ success: true, message: 'Notification marked as read.' });
  })
);

notificationRouter.get(
  '/preferences',
  requireAuth,
  asyncHandler(async (req, res) => {
    const resPref = await db.query('SELECT * FROM notification_preferences WHERE user_id = $1', [req.user!.userId]);
    const p = resPref.rows[0];
    res.json({
      success: true,
      data: {
        preferences: p
          ? {
              inAppEnabled: p.in_app_enabled,
              emailEnabled: p.email_enabled,
              notifyOnMatch: p.notify_on_match,
              notifyOnVerification: p.notify_on_verification,
              notifyOnHandover: p.notify_on_handover,
              notifyOnStatusChange: p.notify_on_status_change,
            }
          : {
              inAppEnabled: true,
              emailEnabled: true,
              notifyOnMatch: true,
              notifyOnVerification: true,
              notifyOnHandover: true,
              notifyOnStatusChange: true,
            },
      },
    });
  })
);

const prefsSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  notifyOnMatch: z.boolean().optional(),
  notifyOnVerification: z.boolean().optional(),
  notifyOnHandover: z.boolean().optional(),
  notifyOnStatusChange: z.boolean().optional(),
});

notificationRouter.put(
  '/preferences',
  requireAuth,
  validateBody(prefsSchema),
  asyncHandler(async (req, res) => {
    const p = req.body;
    await db.query(
      `INSERT INTO notification_preferences (
        user_id, in_app_enabled, email_enabled, notify_on_match,
        notify_on_verification, notify_on_handover, notify_on_status_change
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (user_id) DO UPDATE SET
        in_app_enabled = COALESCE($2, notification_preferences.in_app_enabled),
        email_enabled = COALESCE($3, notification_preferences.email_enabled),
        notify_on_match = COALESCE($4, notification_preferences.notify_on_match),
        notify_on_verification = COALESCE($5, notification_preferences.notify_on_verification),
        notify_on_handover = COALESCE($6, notification_preferences.notify_on_handover),
        notify_on_status_change = COALESCE($7, notification_preferences.notify_on_status_change),
        updated_at = NOW()`,
      [
        req.user!.userId,
        p.inAppEnabled ?? true,
        p.emailEnabled ?? true,
        p.notifyOnMatch ?? true,
        p.notifyOnVerification ?? true,
        p.notifyOnHandover ?? true,
        p.notifyOnStatusChange ?? true,
      ]
    );
    res.json({ success: true, message: 'Notification preferences updated.' });
  })
);
