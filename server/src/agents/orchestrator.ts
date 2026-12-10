import { db } from '../db/database.js';
import {
  FoundItemAnalysisAgent,
  ImageAnalysisAgent,
  LostItemAnalysisAgent,
  MatchingAgent,
  NotificationAgent,
  OwnershipVerificationEvalAgent,
  OwnershipVerificationQuestionAgent,
  RecoveryCoordinationAgent,
} from './specializedAgents.js';

const imageAgent = new ImageAnalysisAgent();
const lostAgent = new LostItemAnalysisAgent();
const foundAgent = new FoundItemAnalysisAgent();
const matchingAgent = new MatchingAgent();
const verificationQuestionAgent = new OwnershipVerificationQuestionAgent();
const verificationEvalAgent = new OwnershipVerificationEvalAgent();
const notificationAgent = new NotificationAgent();
const recoveryAgent = new RecoveryCoordinationAgent();

async function startWorkflowEvent(
  eventType: string,
  entityType: string,
  entityId: string,
  idempotencyKey: string,
  payload: Record<string, unknown>
): Promise<{ eventId: string; duplicate: boolean }> {
  const existing = await db.query<{ id: string; status: string }>(
    'SELECT id, status FROM workflow_events WHERE idempotency_key = $1',
    [idempotencyKey]
  );

  if (existing.rows.length > 0 && existing.rows[0].status === 'completed') {
    return { eventId: existing.rows[0].id, duplicate: true };
  }

  if (existing.rows.length > 0) {
    await db.query("UPDATE workflow_events SET status = 'processing', updated_at = NOW() WHERE id = $1", [
      existing.rows[0].id,
    ]);
    return { eventId: existing.rows[0].id, duplicate: false };
  }

  const inserted = await db.query<{ id: string }>(
    `INSERT INTO workflow_events (event_type, entity_type, entity_id, idempotency_key, status, payload)
     VALUES ($1, $2, $3, $4, 'processing', $5::jsonb)
     RETURNING id`,
    [eventType, entityType, entityId, idempotencyKey, JSON.stringify(payload)]
  );
  return { eventId: inserted.rows[0].id, duplicate: false };
}

export class AgentOrchestrator {
  async handleReportSubmitted(params: {
    reportType: 'lost' | 'found';
    reportId: string;
    userId: string;
    itemName: string;
    uploadedImages: Array<{ imageId: string; mimeType: string; buffer: Buffer }>;
    idempotencyNonce?: string;
  }) {
    const idempotencyKey = `report:${params.reportType}:${params.reportId}:${params.idempotencyNonce || 'submit'}`;
    const event = await startWorkflowEvent(
      `${params.reportType.toUpperCase()}_REPORT_SUBMITTED`,
      `${params.reportType}_reports`,
      params.reportId,
      idempotencyKey,
      { itemName: params.itemName, imageCount: params.uploadedImages.length }
    );

    if (event.duplicate) {
      return { workflowEventId: event.eventId, duplicateSkipped: true, matches: [] };
    }

    const context = {
      workflowEventId: event.eventId,
      triggerEntityType: `${params.reportType}_reports`,
      triggerEntityId: params.reportId,
    };

    try {
      // Step 1: Image Analysis Agent for each uploaded image
      for (const img of params.uploadedImages) {
        await imageAgent.run(
          {
            imageId: img.imageId,
            reportType: params.reportType,
            reportId: params.reportId,
            mimeType: img.mimeType,
            imageBuffer: img.buffer,
          },
          context
        );
      }

      // Step 2: Lost or Found Item Analysis Agent
      if (params.reportType === 'lost') {
        await lostAgent.run({ reportId: params.reportId }, context);
      } else {
        await foundAgent.run({ reportId: params.reportId }, context);
      }

      // Step 3: Matching Agent
      const matchResult = await matchingAgent.run(
        { reportType: params.reportType, reportId: params.reportId },
        context
      );

      // Step 4: Notification Agent (report confirmation + new potential match alerts)
      const pendingNotifications: Array<{
        userId: string;
        type: string;
        title: string;
        message: string;
        relatedEntityType: string;
        relatedEntityId: string;
        dedupeKey: string;
      }> = [
        {
          userId: params.userId,
          type: 'REPORT_SUBMITTED',
          title: `${params.reportType === 'lost' ? 'Lost' : 'Found'} report submitted`,
          message: `Your report for "${params.itemName}" has been analyzed by our AI agents and is now active.`,
          relatedEntityType: `${params.reportType}_reports`,
          relatedEntityId: params.reportId,
          dedupeKey: `report-submitted:${params.reportType}:${params.reportId}`,
        },
      ];

      for (const m of matchResult.output.matches) {
        const isHigh = m.overallScore >= 85;
        const notifType = isHigh ? 'HIGH_CONFIDENCE_MATCH' : 'POTENTIAL_MATCH_DETECTED';
        const scoreLabel = `${Math.round(m.overallScore)}%`;

        pendingNotifications.push({
          userId: m.lostUserId,
          type: notifType,
          title: isHigh ? `High-confidence match (${scoreLabel})` : `Potential match detected (${scoreLabel})`,
          message: `A found item may match your lost report (${scoreLabel} similarity). Complete ownership verification to confirm.`,
          relatedEntityType: 'potential_matches',
          relatedEntityId: m.matchId,
          dedupeKey: `match-lost:${m.matchId}`,
        });

        pendingNotifications.push({
          userId: m.foundUserId,
          type: notifType,
          title: isHigh ? `High-confidence owner match (${scoreLabel})` : `Possible owner match (${scoreLabel})`,
          message: `A lost item report matches the item you found (${scoreLabel} similarity). Do not release the item until verification completes.`,
          relatedEntityType: 'potential_matches',
          relatedEntityId: m.matchId,
          dedupeKey: `match-found:${m.matchId}`,
        });
      }

      await notificationAgent.run({ notifications: pendingNotifications }, context);

      await db.query("UPDATE workflow_events SET status = 'completed', updated_at = NOW() WHERE id = $1", [
        event.eventId,
      ]);

      return {
        workflowEventId: event.eventId,
        duplicateSkipped: false,
        matches: matchResult.output.matches,
      };
    } catch (err) {
      await db.query(
        "UPDATE workflow_events SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2",
        [err instanceof Error ? err.message : 'Orchestrator failure', event.eventId]
      );
      throw err;
    }
  }

  async startOwnershipVerification(params: { matchId: string; claimantUserId: string; finderUserId: string }) {
    const idempotencyKey = `verify-start:${params.matchId}:${params.claimantUserId}`;
    const event = await startWorkflowEvent(
      'OWNERSHIP_VERIFICATION_STARTED',
      'potential_matches',
      params.matchId,
      idempotencyKey,
      { claimantUserId: params.claimantUserId }
    );

    const context = {
      workflowEventId: event.eventId,
      triggerEntityType: 'potential_matches',
      triggerEntityId: params.matchId,
    };

    try {
      const qRes = await verificationQuestionAgent.run({ matchId: params.matchId }, context);
      const recRes = await recoveryAgent.run(
        {
          matchId: params.matchId,
          claimantUserId: params.claimantUserId,
          finderUserId: params.finderUserId,
          targetStatus: 'VERIFICATION_PENDING',
          notes: 'Verification questions generated from hidden attributes.',
        },
        context
      );

      await db.query("UPDATE potential_matches SET status = 'VERIFICATION_PENDING', updated_at = NOW() WHERE id = $1", [
        params.matchId,
      ]);
      await db.query(
        `UPDATE lost_reports SET status = 'VERIFICATION_PENDING', updated_at = NOW()
         WHERE id = (SELECT lost_report_id FROM potential_matches WHERE id = $1)`,
        [params.matchId]
      );
      await db.query(
        `UPDATE found_reports SET status = 'VERIFICATION_PENDING', updated_at = NOW()
         WHERE id = (SELECT found_report_id FROM potential_matches WHERE id = $1)`,
        [params.matchId]
      );

      await notificationAgent.run(
        {
          notifications: [
            {
              userId: params.claimantUserId,
              type: 'OWNERSHIP_VERIFICATION_REQUESTED',
              title: 'Ownership verification ready',
              message: 'Answer the verification questions in the Verification Center to verify ownership.',
              relatedEntityType: 'potential_matches',
              relatedEntityId: params.matchId,
              dedupeKey: `verify-req:${params.matchId}:${params.claimantUserId}`,
            },
          ],
        },
        context
      );

      await db.query("UPDATE workflow_events SET status = 'completed', updated_at = NOW() WHERE id = $1", [
        event.eventId,
      ]);

      return {
        workflowEventId: event.eventId,
        questionsCount: qRes.output.questionsCreated,
        recoveryRequestId: recRes.output.recoveryRequestId,
      };
    } catch (err) {
      await db.query(
        "UPDATE workflow_events SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2",
        [err instanceof Error ? err.message : 'Verification start failed', event.eventId]
      );
      throw err;
    }
  }

  async evaluateVerificationSubmission(params: {
    matchId: string;
    claimantUserId: string;
    finderUserId: string;
    attemptNumber: number;
    answers: Array<{ questionId: string; answerText: string }>;
  }) {
    const idempotencyKey = `verify-eval:${params.matchId}:${params.claimantUserId}:attempt-${params.attemptNumber}`;
    const event = await startWorkflowEvent(
      'OWNERSHIP_VERIFICATION_SUBMITTED',
      'potential_matches',
      params.matchId,
      idempotencyKey,
      { attemptNumber: params.attemptNumber }
    );

    const context = {
      workflowEventId: event.eventId,
      triggerEntityType: 'potential_matches',
      triggerEntityId: params.matchId,
    };

    try {
      const evalRes = await verificationEvalAgent.run(
        {
          matchId: params.matchId,
          claimantUserId: params.claimantUserId,
          attemptNumber: params.attemptNumber,
          answers: params.answers,
        },
        context
      );

      const targetStatus = evalRes.output.recommendedStatus;

      await recoveryAgent.run(
        {
          matchId: params.matchId,
          claimantUserId: params.claimantUserId,
          finderUserId: params.finderUserId,
          targetStatus,
          notes: evalRes.output.summaryNotes,
        },
        context
      );

      await db.query('UPDATE potential_matches SET status = $1, updated_at = NOW() WHERE id = $2', [
        targetStatus,
        params.matchId,
      ]);
      await db.query(
        `UPDATE lost_reports SET status = $1, updated_at = NOW()
         WHERE id = (SELECT lost_report_id FROM potential_matches WHERE id = $2)`,
        [targetStatus, params.matchId]
      );
      await db.query(
        `UPDATE found_reports SET status = $1, updated_at = NOW()
         WHERE id = (SELECT found_report_id FROM potential_matches WHERE id = $2)`,
        [targetStatus, params.matchId]
      );

      const notifications: Array<{
        userId: string;
        type: string;
        title: string;
        message: string;
        relatedEntityType: string;
        relatedEntityId: string;
        dedupeKey: string;
      }> = [
        {
          userId: params.claimantUserId,
          type: targetStatus === 'ADMIN_REVIEW_REQUIRED' ? 'ADMIN_REVIEW_REQUIRED' : 'VERIFICATION_COMPLETED',
          title:
            targetStatus === 'VERIFICATION_APPROVED'
              ? 'Ownership verification approved'
              : 'Verification submitted for admin review',
          message:
            targetStatus === 'VERIFICATION_APPROVED'
              ? 'Your answers matched the item records. Proceed to the Recovery Center to coordinate handover.'
              : 'Your verification answers have been logged and queued for administrator review.',
          relatedEntityType: 'potential_matches',
          relatedEntityId: params.matchId,
          dedupeKey: `verify-eval-claimant:${params.matchId}:att-${params.attemptNumber}`,
        },
      ];

      if (targetStatus === 'VERIFICATION_APPROVED') {
        notifications.push({
          userId: params.finderUserId,
          type: 'VERIFICATION_COMPLETED',
          title: 'Owner verified — ready for handover',
          message: 'Ownership verification succeeded. You can now coordinate secure item handover.',
          relatedEntityType: 'potential_matches',
          relatedEntityId: params.matchId,
          dedupeKey: `verify-eval-finder:${params.matchId}:att-${params.attemptNumber}`,
        });
      }

      await notificationAgent.run({ notifications }, context);

      await db.query('UPDATE workflow_events SET status = $1, updated_at = NOW() WHERE id = $2', [
        evalRes.output.requiresAdminReview ? 'awaiting_human_approval' : 'completed',
        event.eventId,
      ]);

      return evalRes.output;
    } catch (err) {
      await db.query(
        "UPDATE workflow_events SET status = 'failed', error_message = $1, updated_at = NOW() WHERE id = $2",
        [err instanceof Error ? err.message : 'Verification eval failed', event.eventId]
      );
      throw err;
    }
  }
}

export const orchestrator = new AgentOrchestrator();
