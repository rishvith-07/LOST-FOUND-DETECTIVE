import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { createManualAdminMatch, runMatchingForLostReport } from '../services/matchingEngine.js';
import { createNotification } from '../services/notificationService.js';
import { getImagesForReports } from '../services/reportHelpers.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { redactSensitivePatterns } from '../utils/sanitize.js';

export const matchRouter = Router();

matchRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!isAdmin) {
      params.push(req.user!.userId);
      conditions.push(`(lr.user_id = $${params.length} OR fr.user_id = $${params.length})`);
    }

    if (req.query.status) {
      params.push(String(req.query.status));
      conditions.push(`pm.status = $${params.length}`);
    }

    if (req.query.confidenceTier) {
      params.push(String(req.query.confidenceTier));
      conditions.push(`pm.confidence_tier = $${params.length}`);
    }

    if (req.query.minScore) {
      params.push(Number(req.query.minScore));
      conditions.push(`pm.overall_score >= $${params.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderBy = req.query.sort === 'recent' ? 'pm.created_at DESC' : 'pm.overall_score DESC, pm.created_at DESC';

    const rowsRes = await db.query<Record<string, unknown> & {
      id: string;
      lost_report_id: string;
      found_report_id: string;
      lost_user_id: string;
      found_user_id: string;
      found_is_anonymous: boolean;
      lost_description: string;
      found_description: string;
    }>(
      `SELECT pm.*,
              ms.image_similarity, ms.description_similarity, ms.category_similarity,
              ms.color_similarity, ms.location_proximity, ms.date_proximity,
              ms.brand_feature_similarity, ms.weights_snapshot,
              lr.report_code AS lost_code, lr.item_name AS lost_item_name, lr.color AS lost_color,
              lr.brand AS lost_brand, lr.last_known_location AS lost_location, lr.date_lost,
              lr.description AS lost_description, lr.user_id AS lost_user_id,
              fr.report_code AS found_code, fr.item_name AS found_item_name, fr.color AS found_color,
              fr.brand AS found_brand, fr.found_location, fr.date_found,
              fr.description AS found_description, fr.user_id AS found_user_id,
              fr.is_anonymous_to_public AS found_is_anonymous,
              c.name AS category_name
       FROM potential_matches pm
       JOIN match_scores ms ON ms.match_id = pm.id
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       JOIN categories c ON c.id = lr.category_id
       ${whereSql}
       ORDER BY ${orderBy}`,
      params
    );

    const lostImgs = await getImagesForReports(
      'lost',
      rowsRes.rows.map((r) => r.lost_report_id)
    );
    const foundImgs = await getImagesForReports(
      'found',
      rowsRes.rows.map((r) => r.found_report_id)
    );

    const matches = rowsRes.rows.map((r) => ({
      id: r.id,
      overallScore: Number(r.overall_score),
      confidenceTier: r.confidence_tier,
      status: r.status,
      matchSource: r.match_source,
      explanation: r.explanation,
      categoryName: r.category_name,
      viewerRoleInMatch: isAdmin
        ? 'admin'
        : r.lost_user_id === req.user!.userId
        ? 'claimant'
        : 'finder',
      scores: {
        imageSimilarity: Number(r.image_similarity),
        descriptionSimilarity: Number(r.description_similarity),
        categorySimilarity: Number(r.category_similarity),
        colorSimilarity: Number(r.color_similarity),
        locationProximity: Number(r.location_proximity),
        dateProximity: Number(r.date_proximity),
        brandFeatureSimilarity: Number(r.brand_feature_similarity),
        weights: r.weights_snapshot,
      },
      lostReport: {
        id: r.lost_report_id,
        reportCode: r.lost_code,
        itemName: r.lost_item_name,
        color: r.lost_color,
        brand: r.lost_brand,
        location: r.lost_location,
        dateLost: r.date_lost,
        description:
          isAdmin || r.lost_user_id === req.user!.userId
            ? r.lost_description
            : redactSensitivePatterns(r.lost_description),
        images: lostImgs.get(r.lost_report_id) || [],
      },
      foundReport: {
        id: r.found_report_id,
        reportCode: r.found_code,
        itemName: r.found_item_name,
        color: r.found_color,
        brand: r.found_brand,
        location: r.found_location,
        dateFound: r.date_found,
        description:
          isAdmin || r.found_user_id === req.user!.userId
            ? r.found_description
            : redactSensitivePatterns(r.found_description),
        isAnonymous: r.found_is_anonymous,
        images: foundImgs.get(r.found_report_id) || [],
      },
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({ success: true, data: { matches } });
  })
);

matchRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const resRow = await db.query<Record<string, unknown> & {
      id: string;
      lost_report_id: string;
      found_report_id: string;
      lost_user_id: string;
      found_user_id: string;
      lost_description: string;
      found_description: string;
    }>(
      `SELECT pm.*,
              ms.image_similarity, ms.description_similarity, ms.category_similarity,
              ms.color_similarity, ms.location_proximity, ms.date_proximity,
              ms.brand_feature_similarity, ms.weights_snapshot,
              lr.report_code AS lost_code, lr.item_name AS lost_item_name, lr.color AS lost_color,
              lr.brand AS lost_brand, lr.last_known_location AS lost_location, lr.date_lost,
              lr.description AS lost_description, lr.distinctive_features, lr.user_id AS lost_user_id,
              fr.report_code AS found_code, fr.item_name AS found_item_name, fr.color AS found_color,
              fr.brand AS found_brand, fr.found_location, fr.date_found,
              fr.description AS found_description, fr.additional_observations,
              fr.custody_location, fr.user_id AS found_user_id, fr.is_anonymous_to_public,
              c.name AS category_name
       FROM potential_matches pm
       JOIN match_scores ms ON ms.match_id = pm.id
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       JOIN categories c ON c.id = lr.category_id
       WHERE pm.id = $1`,
      [req.params.id]
    );

    const r = resRow.rows[0];
    if (!r) throw new AppError('Match not found.', 404, 'NOT_FOUND');

    if (!isAdmin && r.lost_user_id !== req.user!.userId && r.found_user_id !== req.user!.userId) {
      throw new AppError('You do not have access to this match.', 403, 'FORBIDDEN');
    }

    const lostImgs = await getImagesForReports('lost', [r.lost_report_id]);
    const foundImgs = await getImagesForReports('found', [r.found_report_id]);

    res.json({
      success: true,
      data: {
        match: {
          id: r.id,
          overallScore: Number(r.overall_score),
          confidenceTier: r.confidence_tier,
          status: r.status,
          matchSource: r.match_source,
          explanation: r.explanation,
          reviewNotes: r.review_notes,
          categoryName: r.category_name,
          viewerRoleInMatch: isAdmin
            ? 'admin'
            : r.lost_user_id === req.user!.userId
            ? 'claimant'
            : 'finder',
          scores: {
            imageSimilarity: Number(r.image_similarity),
            descriptionSimilarity: Number(r.description_similarity),
            categorySimilarity: Number(r.category_similarity),
            colorSimilarity: Number(r.color_similarity),
            locationProximity: Number(r.location_proximity),
            dateProximity: Number(r.date_proximity),
            brandFeatureSimilarity: Number(r.brand_feature_similarity),
            weights: r.weights_snapshot,
          },
          lostReport: {
            id: r.lost_report_id,
            reportCode: r.lost_code,
            itemName: r.lost_item_name,
            color: r.lost_color,
            brand: r.lost_brand,
            location: r.lost_location,
            dateLost: r.date_lost,
            description:
              isAdmin || r.lost_user_id === req.user!.userId
                ? r.lost_description
                : redactSensitivePatterns(r.lost_description),
            ...(isAdmin || r.lost_user_id === req.user!.userId
              ? { distinctiveFeatures: r.distinctive_features }
              : {}),
            images: lostImgs.get(r.lost_report_id) || [],
          },
          foundReport: {
            id: r.found_report_id,
            reportCode: r.found_code,
            itemName: r.found_item_name,
            color: r.found_color,
            brand: r.found_brand,
            location: r.found_location,
            dateFound: r.date_found,
            description:
              isAdmin || r.found_user_id === req.user!.userId
                ? r.found_description
                : redactSensitivePatterns(r.found_description),
            ...(isAdmin || r.found_user_id === req.user!.userId
              ? {
                  additionalObservations: r.additional_observations,
                  custodyLocation: r.custody_location,
                }
              : {}),
            images: foundImgs.get(r.found_report_id) || [],
          },
          createdAt: r.created_at,
          updatedAt: r.updated_at,
        },
      },
    });
  })
);

const reviewMatchSchema = z.object({
  decision: z.enum(['approve_for_verification', 'reject_match', 'require_admin_review']),
  notes: z.string().trim().max(500).optional(),
});

matchRouter.post(
  '/:id/review',
  requireAuth,
  validateBody(reviewMatchSchema),
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const matchRes = await db.query<{
      id: string;
      lost_user_id: string;
      found_user_id: string;
      status: string;
    }>(
      `SELECT pm.id, lr.user_id AS lost_user_id, fr.user_id AS found_user_id, pm.status
       FROM potential_matches pm
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN found_reports fr ON fr.id = pm.found_report_id
       WHERE pm.id = $1`,
      [req.params.id]
    );
    const match = matchRes.rows[0];
    if (!match) throw new AppError('Match not found.', 404, 'NOT_FOUND');

    const isParticipant =
      match.lost_user_id === req.user!.userId || match.found_user_id === req.user!.userId;
    if (!isAdmin && !isParticipant) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const { decision, notes } = req.body;
    const nextStatus =
      decision === 'reject_match'
        ? 'REJECTED'
        : decision === 'require_admin_review'
        ? 'ADMIN_REVIEW_REQUIRED'
        : 'VERIFICATION_PENDING';

    await db.query(
      `UPDATE potential_matches
       SET status = $1, reviewed_by = $2, review_notes = $3, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $4`,
      [nextStatus, req.user!.userId, notes || null, match.id]
    );

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'MATCH_REVIEWED',
      resourceType: 'potential_matches',
      resourceId: match.id,
      details: { decision, nextStatus, notes },
    });

    res.json({ success: true, data: { matchId: match.id, status: nextStatus } });
  })
);

const manualMatchSchema = z.object({
  lostReportId: z.string().uuid(),
  foundReportId: z.string().uuid(),
  notes: z.string().trim().max(500).optional(),
});

matchRouter.post(
  '/manual',
  requireAuth,
  requireRole('admin', 'super_admin'),
  validateBody(manualMatchSchema),
  asyncHandler(async (req, res) => {
    const match = await createManualAdminMatch(
      req.body.lostReportId,
      req.body.foundReportId,
      req.user!.userId,
      req.body.notes
    );

    await createNotification({
      userId: match.lostUserId,
      type: 'POTENTIAL_MATCH_DETECTED',
      title: 'Administrator linked a potential match',
      message: 'An administrator identified a potential match for your lost item. Complete verification to proceed.',
      relatedEntityType: 'potential_matches',
      relatedEntityId: match.matchId,
      dedupeKey: `manual-match-lost:${match.matchId}`,
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'MANUAL_MATCH_CREATED',
      resourceType: 'potential_matches',
      resourceId: match.matchId,
    });

    res.status(201).json({ success: true, data: { match } });
  })
);

matchRouter.post(
  '/recalculate/:lostReportId',
  requireAuth,
  requireRole('admin', 'super_admin'),
  asyncHandler(async (req, res) => {
    const matches = await runMatchingForLostReport(String(req.params.lostReportId));
    res.json({ success: true, data: { recalculatedCount: matches.length, matches } });
  })
);
