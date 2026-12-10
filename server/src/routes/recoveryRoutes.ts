import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createRecoverySchema, updateRecoveryStatusSchema } from '../schemas/reportSchemas.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { stripHtml } from '../utils/sanitize.js';

export const recoveryRouter = Router();

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  VERIFICATION_PENDING: ['VERIFICATION_IN_PROGRESS', 'VERIFICATION_APPROVED', 'ADMIN_REVIEW_REQUIRED', 'REJECTED', 'DISPUTED'],
  VERIFICATION_IN_PROGRESS: ['VERIFICATION_APPROVED', 'ADMIN_REVIEW_REQUIRED', 'REJECTED', 'DISPUTED'],
  ADMIN_REVIEW_REQUIRED: ['VERIFICATION_APPROVED', 'REJECTED', 'DISPUTED'],
  VERIFICATION_APPROVED: ['HANDOVER_PENDING', 'DISPUTED'],
  HANDOVER_PENDING: ['RECOVERED', 'DISPUTED', 'ADMIN_REVIEW_REQUIRED'],
  RECOVERED: ['CLOSED', 'DISPUTED'],
  DISPUTED: ['VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'REJECTED', 'CLOSED'],
  CLOSED: [],
  REJECTED: [],
  EXPIRED: [],
};

async function syncParentStatuses(matchId: string, status: string) {
  await db.query('UPDATE potential_matches SET status = $1, updated_at = NOW() WHERE id = $2', [status, matchId]);
  await db.query(
    `UPDATE lost_reports SET status = $1, updated_at = NOW()
     WHERE id = (SELECT lost_report_id FROM potential_matches WHERE id = $2)`,
    [status, matchId]
  );
  await db.query(
    `UPDATE found_reports SET status = $1, updated_at = NOW()
     WHERE id = (SELECT found_report_id FROM potential_matches WHERE id = $2)`,
    [status, matchId]
  );
}

recoveryRouter.post(
  '/',
  requireAuth,
  validateBody(createRecoverySchema),
  asyncHandler(async (req, res) => {
    const matchRes = await db.query<{
      id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
    }>(
      `SELECT pm.id, pm.status, lr.user_id AS claimant_user_id, fr.user_id AS finder_user_id
       FROM potential_matches pm
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       WHERE pm.id = $1`,
      [req.body.matchId]
    );

    const match = matchRes.rows[0];
    if (!match) throw new AppError('Match not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (!isAdmin && req.user!.userId !== match.claimant_user_id && req.user!.userId !== match.finder_user_id) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    if (!['VERIFICATION_APPROVED', 'HANDOVER_PENDING'].includes(match.status)) {
      throw new AppError(
        'Recovery handover can only be scheduled after ownership verification is approved.',
        400,
        'VERIFICATION_REQUIRED'
      );
    }

    const existing = await db.query<{ id: string; status: string }>(
      'SELECT id, status FROM recovery_requests WHERE match_id = $1',
      [match.id]
    );

    let recoveryId: string;
    if (existing.rows.length > 0) {
      recoveryId = existing.rows[0].id;
      await db.query(
        `UPDATE recovery_requests
         SET status = 'HANDOVER_PENDING',
             handover_location = COALESCE($1, handover_location),
             handover_scheduled_at = COALESCE($2, handover_scheduled_at),
             handover_notes = COALESCE($3, handover_notes),
             updated_at = NOW()
         WHERE id = $4`,
        [
          req.body.handoverLocation ? stripHtml(req.body.handoverLocation) : null,
          req.body.handoverScheduledAt || null,
          req.body.handoverNotes ? stripHtml(req.body.handoverNotes) : null,
          recoveryId,
        ]
      );
    } else {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO recovery_requests (
          match_id, claimant_user_id, finder_user_id, status,
          handover_location, handover_scheduled_at, handover_notes
        ) VALUES ($1, $2, $3, 'HANDOVER_PENDING', $4, $5, $6)
        RETURNING id`,
        [
          match.id,
          match.claimant_user_id,
          match.finder_user_id,
          req.body.handoverLocation ? stripHtml(req.body.handoverLocation) : null,
          req.body.handoverScheduledAt || null,
          req.body.handoverNotes ? stripHtml(req.body.handoverNotes) : null,
        ]
      );
      recoveryId = inserted.rows[0].id;
    }

    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, $2, 'HANDOVER_PENDING', $3, 'user', 'Handover coordination scheduled')`,
      [recoveryId, existing.rows[0]?.status ?? match.status, req.user!.userId]
    );

    await syncParentStatuses(match.id, 'HANDOVER_PENDING');

    const otherUserId =
      req.user!.userId === match.claimant_user_id ? match.finder_user_id : match.claimant_user_id;
    await createNotification({
      userId: otherUserId,
      type: 'HANDOVER_SCHEDULED',
      title: 'Handover coordination updated',
      message: `Handover details have been updated${req.body.handoverLocation ? ` at ${req.body.handoverLocation}` : ''}.`,
      relatedEntityType: 'recovery_requests',
      relatedEntityId: recoveryId,
    });

    const row = await db.query('SELECT * FROM recovery_requests WHERE id = $1', [recoveryId]);
    res.status(201).json({ success: true, data: { recovery: row.rows[0] } });
  })
);

recoveryRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const params: unknown[] = [];
    const whereSql = isAdmin
      ? ''
      : (() => {
          params.push(req.user!.userId);
          return 'WHERE rr.claimant_user_id = $1 OR rr.finder_user_id = $1';
        })();

    const resRows = await db.query<Record<string, unknown>>(
      `SELECT rr.*,
              pm.overall_score, pm.confidence_tier,
              lr.report_code AS lost_code, lr.item_name AS lost_item_name,
              fr.report_code AS found_code, fr.item_name AS found_item_name,
              fr.custody_location, fr.is_anonymous_to_public,
              cp.full_name AS claimant_name,
              fp.full_name AS finder_name
       FROM recovery_requests rr
       JOIN potential_matches pm ON pm.id = rr.match_id
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       JOIN profiles cp ON cp.user_id = rr.claimant_user_id
       JOIN profiles fp ON fp.user_id = rr.finder_user_id
       ${whereSql}
       ORDER BY rr.updated_at DESC`,
      params
    );

    const items = resRows.rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      status: r.status,
      overallScore: Number(r.overall_score),
      confidenceTier: r.confidence_tier,
      lostCode: r.lost_code,
      lostItemName: r.lost_item_name,
      foundCode: r.found_code,
      foundItemName: r.found_item_name,
      custodyLocation:
        r.status === 'VERIFICATION_APPROVED' || r.status === 'HANDOVER_PENDING' || r.status === 'RECOVERED' || isAdmin
          ? r.custody_location
          : 'Released upon verification approval',
      claimantUserId: r.claimant_user_id,
      claimantName: r.claimant_name,
      finderUserId: r.finder_user_id,
      finderDisplayName:
        r.is_anonymous_to_public && !isAdmin && req.user!.userId !== r.finder_user_id
          ? 'Anonymous Finder (Admin Custody)'
          : r.finder_name,
      handoverLocation: r.handover_location,
      handoverScheduledAt: r.handover_scheduled_at,
      handoverNotes: r.handover_notes,
      claimantConfirmed: r.claimant_confirmed,
      finderConfirmed: r.finder_confirmed,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({ success: true, data: { recoveries: items } });
  })
);

recoveryRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const rowRes = await db.query<Record<string, unknown> & {
      id: string;
      claimant_user_id: string;
      finder_user_id: string;
      is_anonymous_to_public: boolean;
    }>(
      `SELECT rr.*, pm.overall_score, lr.report_code AS lost_code, lr.item_name AS lost_item_name,
              fr.report_code AS found_code, fr.item_name AS found_item_name, fr.custody_location,
              fr.is_anonymous_to_public, cp.full_name AS claimant_name, fp.full_name AS finder_name
       FROM recovery_requests rr
       JOIN potential_matches pm ON pm.id = rr.match_id
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       JOIN profiles cp ON cp.user_id = rr.claimant_user_id
       JOIN profiles fp ON fp.user_id = rr.finder_user_id
       WHERE rr.id = $1`,
      [req.params.id]
    );
    const r = rowRes.rows[0];
    if (!r) throw new AppError('Recovery request not found.', 404, 'NOT_FOUND');

    if (!isAdmin && r.claimant_user_id !== req.user!.userId && r.finder_user_id !== req.user!.userId) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const historyRes = await db.query(
      `SELECT rh.*, p.full_name AS actor_name
       FROM recovery_history rh
       LEFT JOIN profiles p ON p.user_id = rh.actor_user_id
       WHERE rh.recovery_request_id = $1
       ORDER BY rh.created_at ASC`,
      [r.id]
    );

    const messagesRes = await db.query<{
      id: string;
      sender_user_id: string;
      message_text: string;
      is_system_message: boolean;
      created_at: string;
      sender_name: string;
    }>(
      `SELECT rm.*, p.full_name AS sender_name
       FROM recovery_messages rm
       JOIN profiles p ON p.user_id = rm.sender_user_id
       WHERE rm.recovery_request_id = $1
       ORDER BY rm.created_at ASC`,
      [r.id]
    );

    res.json({
      success: true,
      data: {
        recovery: {
          id: r.id,
          matchId: r.match_id,
          status: r.status,
          overallScore: Number(r.overall_score),
          lostCode: r.lost_code,
          lostItemName: r.lost_item_name,
          foundCode: r.found_code,
          foundItemName: r.found_item_name,
          custodyLocation: r.custody_location,
          claimantUserId: r.claimant_user_id,
          claimantName: r.claimant_name,
          finderUserId: r.finder_user_id,
          finderDisplayName:
            r.is_anonymous_to_public && !isAdmin && req.user!.userId !== r.finder_user_id
              ? 'Anonymous Finder (Admin Custody)'
              : r.finder_name,
          handoverLocation: r.handover_location,
          handoverScheduledAt: r.handover_scheduled_at,
          handoverNotes: r.handover_notes,
          claimantConfirmed: r.claimant_confirmed,
          claimantConfirmedAt: r.claimant_confirmed_at,
          finderConfirmed: r.finder_confirmed,
          finderConfirmedAt: r.finder_confirmed_at,
        },
        history: historyRes.rows,
        messages: messagesRes.rows.map((m) => ({
          id: m.id,
          senderUserId: m.sender_user_id,
          senderDisplayName:
            r.is_anonymous_to_public && m.sender_user_id === r.finder_user_id && !isAdmin && req.user!.userId !== r.finder_user_id
              ? 'Anonymous Finder'
              : m.sender_name,
          messageText: m.message_text,
          isSystemMessage: m.is_system_message,
          createdAt: m.created_at,
        })),
      },
    });
  })
);

recoveryRouter.put(
  '/:id/status',
  requireAuth,
  validateBody(updateRecoveryStatusSchema),
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const existing = await db.query<{
      id: string;
      match_id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
      claimant_confirmed: boolean;
      finder_confirmed: boolean;
    }>('SELECT * FROM recovery_requests WHERE id = $1', [req.params.id]);

    const rec = existing.rows[0];
    if (!rec) throw new AppError('Recovery request not found.', 404, 'NOT_FOUND');

    if (!isAdmin && rec.claimant_user_id !== req.user!.userId && rec.finder_user_id !== req.user!.userId) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const nextStatus = req.body.status;
    if (nextStatus !== rec.status) {
      const allowed = ALLOWED_TRANSITIONS[rec.status] || [];
      if (!allowed.includes(nextStatus)) {
        throw new AppError(`Invalid state transition from ${rec.status} to ${nextStatus}.`, 400, 'INVALID_TRANSITION');
      }
      if (nextStatus === 'RECOVERED' && (!rec.claimant_confirmed || !rec.finder_confirmed)) {
        throw new AppError(
          'Item cannot be marked RECOVERED until both claimant and finder confirm handover.',
          400,
          'DUAL_CONFIRMATION_REQUIRED'
        );
      }
      if (nextStatus === 'VERIFICATION_APPROVED' && !isAdmin) {
        throw new AppError('Only an administrator can manually set VERIFICATION_APPROVED.', 403, 'FORBIDDEN');
      }
    }

    await db.query(
      `UPDATE recovery_requests
       SET status = $1,
           handover_location = COALESCE($2, handover_location),
           handover_scheduled_at = COALESCE($3::timestamptz, handover_scheduled_at),
           handover_notes = COALESCE($4, handover_notes),
           closed_at = CASE WHEN $5::boolean THEN NOW() ELSE closed_at END,
           updated_at = NOW()
       WHERE id = $6`,
      [
        nextStatus,
        req.body.handoverLocation ? stripHtml(req.body.handoverLocation) : null,
        req.body.handoverScheduledAt === undefined ? null : req.body.handoverScheduledAt,
        req.body.handoverNotes ? stripHtml(req.body.handoverNotes) : null,
        nextStatus === 'CLOSED',
        rec.id,
      ]
    );

    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        rec.id,
        rec.status,
        nextStatus,
        req.user!.userId,
        isAdmin ? 'admin' : 'user',
        req.body.notes || `Status updated to ${nextStatus}`,
      ]
    );

    await syncParentStatuses(rec.match_id, nextStatus);

    if (nextStatus === 'CLOSED') {
      await createNotification({
        userId: rec.claimant_user_id,
        type: 'REPORT_CLOSED',
        title: 'Recovery case closed',
        message: 'Your item recovery case has been closed.',
        relatedEntityType: 'recovery_requests',
        relatedEntityId: rec.id,
        dedupeKey: `closed-claimant:${rec.id}`,
      });
      await createNotification({
        userId: rec.finder_user_id,
        type: 'REPORT_CLOSED',
        title: 'Found report case closed',
        message: 'The handover and recovery case has been marked closed. Thank you for helping!',
        relatedEntityType: 'recovery_requests',
        relatedEntityId: rec.id,
        dedupeKey: `closed-finder:${rec.id}`,
      });
    }

    const updated = await db.query('SELECT * FROM recovery_requests WHERE id = $1', [rec.id]);
    res.json({ success: true, data: { recovery: updated.rows[0] } });
  })
);

recoveryRouter.post(
  '/:id/confirm',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const existing = await db.query<{
      id: string;
      match_id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
      claimant_confirmed: boolean;
      finder_confirmed: boolean;
    }>('SELECT * FROM recovery_requests WHERE id = $1', [req.params.id]);

    const rec = existing.rows[0];
    if (!rec) throw new AppError('Recovery request not found.', 404, 'NOT_FOUND');

    if (!['VERIFICATION_APPROVED', 'HANDOVER_PENDING'].includes(rec.status)) {
      throw new AppError(
        `Handover confirmation is not permitted in ${rec.status} status.`,
        400,
        'INVALID_STATE'
      );
    }

    let nextClaimantConfirmed = rec.claimant_confirmed;
    let nextFinderConfirmed = rec.finder_confirmed;

    if (req.user!.userId === rec.claimant_user_id) {
      nextClaimantConfirmed = true;
    } else if (req.user!.userId === rec.finder_user_id || isAdmin) {
      nextFinderConfirmed = true;
    } else {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const bothConfirmed = nextClaimantConfirmed && nextFinderConfirmed;
    const nextStatus = bothConfirmed ? 'RECOVERED' : 'HANDOVER_PENDING';

    await db.query(
      `UPDATE recovery_requests
       SET claimant_confirmed = $1,
           claimant_confirmed_at = CASE WHEN $1 AND claimant_confirmed_at IS NULL THEN NOW() ELSE claimant_confirmed_at END,
           finder_confirmed = $2,
           finder_confirmed_at = CASE WHEN $2 AND finder_confirmed_at IS NULL THEN NOW() ELSE finder_confirmed_at END,
           status = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [nextClaimantConfirmed, nextFinderConfirmed, nextStatus, rec.id]
    );

    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        rec.id,
        rec.status,
        nextStatus,
        req.user!.userId,
        isAdmin ? 'admin' : 'user',
        bothConfirmed
          ? 'Both parties confirmed handover; item marked RECOVERED.'
          : 'One party confirmed handover; awaiting second party confirmation.',
      ]
    );

    await syncParentStatuses(rec.match_id, nextStatus);

    if (bothConfirmed) {
      await createNotification({
        userId: rec.claimant_user_id,
        type: 'ITEM_RECOVERED',
        title: 'Item marked as RECOVERED',
        message: 'Both parties confirmed the handover. You may now close the report.',
        relatedEntityType: 'recovery_requests',
        relatedEntityId: rec.id,
        dedupeKey: `recovered-claimant:${rec.id}`,
      });
      await createNotification({
        userId: rec.finder_user_id,
        type: 'ITEM_RECOVERED',
        title: 'Item recovery confirmed',
        message: 'Both parties confirmed the handover. Thank you for returning the item!',
        relatedEntityType: 'recovery_requests',
        relatedEntityId: rec.id,
        dedupeKey: `recovered-finder:${rec.id}`,
      });
    }

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: bothConfirmed ? 'ITEM_RECOVERED' : 'HANDOVER_PARTIAL_CONFIRM',
      resourceType: 'recovery_requests',
      resourceId: rec.id,
    });

    const updated = await db.query('SELECT * FROM recovery_requests WHERE id = $1', [rec.id]);
    res.json({ success: true, data: { recovery: updated.rows[0], bothConfirmed } });
  })
);

const messageSchema = z.object({
  messageText: z.string().trim().min(1).max(1000),
});

recoveryRouter.post(
  '/:id/messages',
  requireAuth,
  validateBody(messageSchema),
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const recRes = await db.query<{
      id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
    }>('SELECT id, status, claimant_user_id, finder_user_id FROM recovery_requests WHERE id = $1', [req.params.id]);

    const rec = recRes.rows[0];
    if (!rec) throw new AppError('Recovery request not found.', 404, 'NOT_FOUND');

    if (!isAdmin && rec.claimant_user_id !== req.user!.userId && rec.finder_user_id !== req.user!.userId) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    if (!['VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'RECOVERED', 'DISPUTED'].includes(rec.status) && !isAdmin) {
      throw new AppError(
        'Direct coordination messaging opens once ownership verification is approved.',
        400,
        'VERIFICATION_REQUIRED'
      );
    }

    const inserted = await db.query(
      `INSERT INTO recovery_messages (recovery_request_id, sender_user_id, message_text)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [rec.id, req.user!.userId, stripHtml(req.body.messageText)]
    );

    res.status(201).json({ success: true, data: { message: inserted.rows[0] } });
  })
);

const disputeSchema = z.object({
  reason: z.string().trim().min(5).max(200),
  description: z.string().trim().min(10).max(2000),
});

recoveryRouter.post(
  '/:id/dispute',
  requireAuth,
  validateBody(disputeSchema),
  asyncHandler(async (req, res) => {
    const recRes = await db.query<{
      id: string;
      match_id: string;
      status: string;
      claimant_user_id: string;
      finder_user_id: string;
    }>('SELECT * FROM recovery_requests WHERE id = $1', [req.params.id]);
    const rec = recRes.rows[0];
    if (!rec) throw new AppError('Recovery request not found.', 404, 'NOT_FOUND');

    if (rec.claimant_user_id !== req.user!.userId && rec.finder_user_id !== req.user!.userId) {
      throw new AppError('Only involved parties can raise a dispute.', 403, 'FORBIDDEN');
    }

    const dispute = await db.transaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO disputes (match_id, recovery_request_id, raised_by_user_id, reason, description, status)
         VALUES ($1, $2, $3, $4, $5, 'OPEN')
         RETURNING *`,
        [rec.match_id, rec.id, req.user!.userId, stripHtml(req.body.reason), stripHtml(req.body.description)]
      );
      await tx.query("UPDATE recovery_requests SET status = 'DISPUTED', updated_at = NOW() WHERE id = $1", [rec.id]);
      await tx.query(
        `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
         VALUES ($1, $2, 'DISPUTED', $3, 'user', $4)`,
        [rec.id, rec.status, req.user!.userId, `Dispute opened: ${req.body.reason}`]
      );
      return inserted.rows[0];
    });

    await syncParentStatuses(rec.match_id, 'DISPUTED');

    res.status(201).json({ success: true, data: { dispute } });
  })
);
