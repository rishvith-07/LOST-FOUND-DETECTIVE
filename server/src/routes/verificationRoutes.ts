import { Router } from 'express';
import { z } from 'zod';
import { orchestrator } from '../agents/orchestrator.js';
import { db } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { submitVerificationAnswersSchema } from '../schemas/reportSchemas.js';
import { recordAuditLog } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const verificationRouter = Router();

async function getMatchParticipants(matchId: string) {
  const res = await db.query<{
    id: string;
    status: string;
    lost_report_id: string;
    found_report_id: string;
    claimant_user_id: string;
    finder_user_id: string;
  }>(
    `SELECT pm.id, pm.status, pm.lost_report_id, pm.found_report_id,
            lr.user_id AS claimant_user_id, fr.user_id AS finder_user_id
     FROM potential_matches pm
     JOIN lost_reports lr ON lr.id = pm.lost_report_id
     JOIN found_reports fr ON fr.id = pm.found_report_id
     WHERE pm.id = $1`,
    [matchId]
  );
  const row = res.rows[0];
  if (!row) throw new AppError('Match not found.', 404, 'NOT_FOUND');
  return row;
}

verificationRouter.post(
  '/:matchId/start',
  requireAuth,
  asyncHandler(async (req, res) => {
    const match = await getMatchParticipants(String(req.params.matchId));
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';

    if (!isAdmin && match.claimant_user_id !== req.user!.userId) {
      throw new AppError('Only the lost-item owner or an administrator can initiate ownership verification.', 403, 'FORBIDDEN');
    }

    if (match.status === 'REJECTED' || match.status === 'CLOSED' || match.status === 'RECOVERED') {
      throw new AppError(`Cannot start verification when match is in ${match.status} state.`, 400, 'INVALID_STATE');
    }

    const result = await orchestrator.startOwnershipVerification({
      matchId: match.id,
      claimantUserId: match.claimant_user_id,
      finderUserId: match.finder_user_id,
    });

    res.status(201).json({ success: true, data: result });
  })
);

verificationRouter.get(
  '/:matchId/questions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const match = await getMatchParticipants(String(req.params.matchId));
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';

    if (!isAdmin && match.claimant_user_id !== req.user!.userId && match.finder_user_id !== req.user!.userId) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const qRes = await db.query<{
      id: string;
      question_order: number;
      question_text: string;
      question_category: string;
      expected_answer_keywords: string[];
      expected_answer_summary: string;
    }>(
      `SELECT id, question_order, question_text, question_category,
              expected_answer_keywords, expected_answer_summary
       FROM verification_questions
       WHERE match_id = $1
       ORDER BY question_order ASC`,
      [match.id]
    );

    const aRes = await db.query<{
      id: string;
      question_id: string;
      attempt_number: number;
      answer_text: string;
      evaluation_score: string;
      is_consistent: boolean;
      evaluation_notes: string;
      requires_admin_review: boolean;
      created_at: string;
    }>(
      `SELECT id, question_id, attempt_number, answer_text, evaluation_score,
              is_consistent, evaluation_notes, requires_admin_review, created_at
       FROM verification_answers
       WHERE match_id = $1
       ORDER BY attempt_number DESC, created_at ASC`,
      [match.id]
    );

    // NEVER return expected_answer_keywords or expected_answer_summary to claimant or finder!
    const questions = qRes.rows.map((q) => ({
      id: q.id,
      questionOrder: q.question_order,
      questionText: q.question_text,
      questionCategory: q.question_category,
      ...(isAdmin
        ? {
            expectedAnswerKeywords: q.expected_answer_keywords,
            expectedAnswerSummary: q.expected_answer_summary,
          }
        : {}),
    }));

    const attemptsUsed = aRes.rows.reduce((max, a) => Math.max(max, a.attempt_number), 0);

    res.json({
      success: true,
      data: {
        matchId: match.id,
        matchStatus: match.status,
        attemptsUsed,
        maxAttempts: 3,
        questions,
        answers: isAdmin || match.claimant_user_id === req.user!.userId
          ? aRes.rows.map((a) => ({
              id: a.id,
              questionId: a.question_id,
              attemptNumber: a.attempt_number,
              answerText: a.answer_text,
              evaluationScore: isAdmin ? Number(a.evaluation_score) : undefined,
              isConsistent: a.is_consistent,
              evaluationNotes: isAdmin ? a.evaluation_notes : undefined,
              requiresAdminReview: a.requires_admin_review,
              createdAt: a.created_at,
            }))
          : [],
      },
    });
  })
);

verificationRouter.post(
  '/:matchId/answers',
  requireAuth,
  validateBody(submitVerificationAnswersSchema),
  asyncHandler(async (req, res) => {
    const match = await getMatchParticipants(String(req.params.matchId));
    if (match.claimant_user_id !== req.user!.userId) {
      throw new AppError('Only the claimant may submit verification answers.', 403, 'FORBIDDEN');
    }

    if (['VERIFICATION_APPROVED', 'HANDOVER_PENDING', 'RECOVERED', 'CLOSED', 'REJECTED'].includes(match.status)) {
      throw new AppError(`Verification cannot be submitted in status ${match.status}.`, 400, 'INVALID_STATE');
    }

    const qCheck = await db.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM verification_questions WHERE match_id = $1',
      [match.id]
    );
    if (Number(qCheck.rows[0]?.count || 0) === 0) {
      throw new AppError('Verification has not been started for this match yet.', 400, 'VERIFICATION_NOT_STARTED');
    }

    const maxAttemptsRes = await db.query<{ setting_value: { maxVerificationAttempts?: number } }>(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'ai_provider_config'"
    );
    const maxAttempts = maxAttemptsRes.rows[0]?.setting_value?.maxVerificationAttempts ?? 3;

    const attemptsRes = await db.query<{ max_att: string | null }>(
      'SELECT MAX(attempt_number)::text AS max_att FROM verification_answers WHERE match_id = $1 AND claimant_user_id = $2',
      [match.id, req.user!.userId]
    );
    const nextAttempt = Number(attemptsRes.rows[0]?.max_att || 0) + 1;

    if (nextAttempt > maxAttempts) {
      throw new AppError(
        `Maximum verification attempts (${maxAttempts}) reached. Case escalated to administrator review.`,
        429,
        'MAX_VERIFICATION_ATTEMPTS_EXCEEDED'
      );
    }

    const evalSummary = await orchestrator.evaluateVerificationSubmission({
      matchId: match.id,
      claimantUserId: match.claimant_user_id,
      finderUserId: match.finder_user_id,
      attemptNumber: nextAttempt,
      answers: req.body.answers,
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'VERIFICATION_ANSWERS_SUBMITTED',
      resourceType: 'potential_matches',
      resourceId: match.id,
      details: {
        attemptNumber: nextAttempt,
        recommendedStatus: evalSummary.recommendedStatus,
        requiresAdminReview: evalSummary.requiresAdminReview,
      },
    });

    res.json({
      success: true,
      data: {
        attemptNumber: nextAttempt,
        maxAttempts,
        status: evalSummary.recommendedStatus,
        requiresAdminReview: evalSummary.requiresAdminReview,
        message: evalSummary.summaryNotes,
      },
    });
  })
);

const adminDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  notes: z.string().trim().min(3, 'Review notes are required').max(500),
});

verificationRouter.post(
  '/:matchId/admin-decision',
  requireAuth,
  requireRole('admin', 'super_admin'),
  validateBody(adminDecisionSchema),
  asyncHandler(async (req, res) => {
    const match = await getMatchParticipants(String(req.params.matchId));
    const { decision, notes } = req.body;
    const nextStatus = decision === 'APPROVE' ? 'VERIFICATION_APPROVED' : 'REJECTED';

    await db.transaction(async (tx) => {
      await tx.query(
        `UPDATE potential_matches
         SET status = $1, reviewed_by = $2, review_notes = $3, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $4`,
        [nextStatus, req.user!.userId, notes, match.id]
      );

      await tx.query('UPDATE lost_reports SET status = $1, updated_at = NOW() WHERE id = $2', [
        decision === 'APPROVE' ? 'VERIFICATION_APPROVED' : 'LOST_REPORTED',
        match.lost_report_id,
      ]);

      await tx.query('UPDATE found_reports SET status = $1, updated_at = NOW() WHERE id = $2', [
        decision === 'APPROVE' ? 'VERIFICATION_APPROVED' : 'FOUND_REPORTED',
        match.found_report_id,
      ]);

      const recRes = await tx.query<{ id: string; status: string }>(
        'SELECT id, status FROM recovery_requests WHERE match_id = $1',
        [match.id]
      );

      let recoveryId: string;
      let prevStatus: string | null = null;
      if (recRes.rows.length > 0) {
        recoveryId = recRes.rows[0].id;
        prevStatus = recRes.rows[0].status;
        await tx.query(
          `UPDATE recovery_requests
           SET status = $1, admin_approved_by = $2, admin_approved_at = NOW(), updated_at = NOW()
           WHERE id = $3`,
          [nextStatus, req.user!.userId, recoveryId]
        );
      } else {
        const created = await tx.query<{ id: string }>(
          `INSERT INTO recovery_requests (match_id, claimant_user_id, finder_user_id, status, admin_approved_by, admin_approved_at)
           VALUES ($1, $2, $3, $4, $5, NOW())
           RETURNING id`,
          [match.id, match.claimant_user_id, match.finder_user_id, nextStatus, req.user!.userId]
        );
        recoveryId = created.rows[0].id;
      }

      await tx.query(
        `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_user_id, actor_type, notes)
         VALUES ($1, $2, $3, $4, 'admin', $5)`,
        [recoveryId, prevStatus, nextStatus, req.user!.userId, notes]
      );
    });

    await createNotification({
      userId: match.claimant_user_id,
      type: 'VERIFICATION_COMPLETED',
      title: decision === 'APPROVE' ? 'Administrator approved ownership' : 'Ownership claim rejected',
      message:
        decision === 'APPROVE'
          ? 'An administrator verified your ownership claim. Coordinate item handover in the Recovery Center.'
          : `Your ownership claim was not approved by administration. Reason: ${notes}`,
      relatedEntityType: 'potential_matches',
      relatedEntityId: match.id,
      dedupeKey: `admin-verify:${match.id}:${nextStatus}`,
    });

    if (decision === 'APPROVE') {
      await createNotification({
        userId: match.finder_user_id,
        type: 'VERIFICATION_COMPLETED',
        title: 'Ownership verified by administrator',
        message: 'Ownership has been verified. Please coordinate handover in the Recovery Center.',
        relatedEntityType: 'potential_matches',
        relatedEntityId: match.id,
        dedupeKey: `admin-verify-finder:${match.id}`,
      });
    }

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: `ADMIN_VERIFICATION_${decision}`,
      resourceType: 'potential_matches',
      resourceId: match.id,
      details: { notes },
    });

    res.json({ success: true, data: { matchId: match.id, status: nextStatus } });
  })
);
