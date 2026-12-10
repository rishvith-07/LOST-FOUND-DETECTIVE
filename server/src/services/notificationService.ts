import { db } from '../db/database.js';
import { sendEmail } from './emailService.js';

export type NotificationType =
  | 'REPORT_SUBMITTED'
  | 'POTENTIAL_MATCH_DETECTED'
  | 'HIGH_CONFIDENCE_MATCH'
  | 'OWNERSHIP_VERIFICATION_REQUESTED'
  | 'VERIFICATION_COMPLETED'
  | 'ADMIN_REVIEW_REQUIRED'
  | 'HANDOVER_SCHEDULED'
  | 'ITEM_RECOVERED'
  | 'REPORT_CLOSED'
  | 'DISPUTE_OPENED'
  | 'SYSTEM_ALERT';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  dedupeKey?: string;
}

export async function createNotification(input: CreateNotificationInput): Promise<{ created: boolean; id?: string }> {
  // Check duplicate key first to prevent duplicate notifications
  if (input.dedupeKey) {
    const existing = await db.query<{ id: string }>(
      'SELECT id FROM notifications WHERE user_id = $1 AND dedupe_key = $2',
      [input.userId, input.dedupeKey]
    );
    if (existing.rows.length > 0) {
      return { created: false, id: existing.rows[0].id };
    }
  }

  // Respect user preferences
  const prefRes = await db.query<{
    in_app_enabled: boolean;
    email_enabled: boolean;
    notify_on_match: boolean;
    notify_on_verification: boolean;
    notify_on_handover: boolean;
    notify_on_status_change: boolean;
    email: string;
  }>(
    `SELECT COALESCE(np.in_app_enabled, TRUE) AS in_app_enabled,
            COALESCE(np.email_enabled, TRUE) AS email_enabled,
            COALESCE(np.notify_on_match, TRUE) AS notify_on_match,
            COALESCE(np.notify_on_verification, TRUE) AS notify_on_verification,
            COALESCE(np.notify_on_handover, TRUE) AS notify_on_handover,
            COALESCE(np.notify_on_status_change, TRUE) AS notify_on_status_change,
            u.email
     FROM users u
     LEFT JOIN notification_preferences np ON np.user_id = u.id
     WHERE u.id = $1`,
    [input.userId]
  );

  const prefs = prefRes.rows[0];
  if (!prefs) return { created: false };

  const isMatchType = input.type === 'POTENTIAL_MATCH_DETECTED' || input.type === 'HIGH_CONFIDENCE_MATCH';
  const isVerifyType =
    input.type === 'OWNERSHIP_VERIFICATION_REQUESTED' || input.type === 'VERIFICATION_COMPLETED';
  const isHandoverType = input.type === 'HANDOVER_SCHEDULED' || input.type === 'ITEM_RECOVERED';

  if (isMatchType && !prefs.notify_on_match) return { created: false };
  if (isVerifyType && !prefs.notify_on_verification) return { created: false };
  if (isHandoverType && !prefs.notify_on_handover) return { created: false };

  let deliveryChannel: 'in_app' | 'email' | 'both' = 'in_app';
  let deliveryStatus: 'delivered' | 'failed' = 'delivered';
  let deliveryError: string | null = null;

  if (prefs.email_enabled) {
    const emailResult = await sendEmail({
      to: prefs.email,
      subject: `[Lost & Found Detective] ${input.title}`,
      text: input.message,
    });
    if (emailResult.sent) {
      deliveryChannel = prefs.in_app_enabled ? 'both' : 'email';
    } else if (emailResult.provider === 'smtp' && emailResult.error) {
      deliveryError = emailResult.error;
      if (!prefs.in_app_enabled) {
        deliveryStatus = 'failed';
      }
    }
  }

  const insert = await db.query<{ id: string }>(
    `INSERT INTO notifications (
      user_id, type, title, message, related_entity_type, related_entity_id,
      dedupe_key, delivery_channel, delivery_status, delivery_error
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    RETURNING id`,
    [
      input.userId,
      input.type,
      input.title,
      input.message,
      input.relatedEntityType ?? null,
      input.relatedEntityId ?? null,
      input.dedupeKey ?? null,
      deliveryChannel,
      deliveryStatus,
      deliveryError,
    ]
  );

  return { created: insert.rows.length > 0, id: insert.rows[0]?.id };
}
