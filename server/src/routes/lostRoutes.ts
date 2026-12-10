import { Router } from 'express';
import { orchestrator } from '../agents/orchestrator.js';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createLostReportSchema, updateLostReportSchema } from '../schemas/reportSchemas.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  generateReportCode,
  getImagesForReports,
  imageUploadMiddleware,
} from '../services/reportHelpers.js';
import { deleteStoredImage, validateAndStoreImage } from '../services/storageService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { stripHtml } from '../utils/sanitize.js';

export const lostRouter = Router();

lostRouter.post(
  '/',
  requireAuth,
  imageUploadMiddleware.array('images', 5),
  validateBody(createLostReportSchema),
  asyncHandler(async (req, res) => {
    const body = req.body;
    const catCheck = await db.query<{ id: string }>('SELECT id FROM categories WHERE id = $1 AND is_active = TRUE', [
      body.categoryId,
    ]);
    if (catCheck.rows.length === 0) {
      throw new AppError('Invalid or inactive category selected.', 400, 'INVALID_CATEGORY');
    }

    const reportCode = generateReportCode('LOST');
    const status = body.isDraft ? 'DRAFT' : 'LOST_REPORTED';

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO lost_reports (
        report_code, user_id, category_id, item_name, description, brand, color,
        distinctive_features, date_lost, time_lost, last_known_location, building_block,
        latitude, longitude, contact_preference, status, is_draft
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING id`,
      [
        reportCode,
        req.user!.userId,
        body.categoryId,
        stripHtml(body.itemName),
        stripHtml(body.description),
        body.brand ? stripHtml(body.brand) : null,
        stripHtml(body.color),
        body.distinctiveFeatures ? stripHtml(body.distinctiveFeatures) : null,
        body.dateLost,
        body.timeLost || null,
        stripHtml(body.lastKnownLocation),
        body.buildingBlock ? stripHtml(body.buildingBlock) : null,
        body.latitude ?? null,
        body.longitude ?? null,
        body.contactPreference,
        status,
        Boolean(body.isDraft),
      ]
    );
    const reportId = inserted.rows[0].id;

    const files = (req.files as Express.Multer.File[]) || [];
    const uploadedImages: Array<{ imageId: string; mimeType: string; buffer: Buffer }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const stored = await validateAndStoreImage(f, 'lost', reportId);
      const imgInsert = await db.query<{ id: string }>(
        `INSERT INTO item_images (
          report_type, lost_report_id, storage_provider, storage_path, public_url,
          original_filename, mime_type, file_size_bytes, width, height, is_primary
        ) VALUES ('lost', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id`,
        [
          reportId,
          stored.storageProvider,
          stored.storagePath,
          stored.publicUrl,
          stored.originalFilename,
          stored.mimeType,
          stored.fileSizeBytes,
          stored.width,
          stored.height,
          i === 0,
        ]
      );
      uploadedImages.push({
        imageId: imgInsert.rows[0].id,
        mimeType: stored.mimeType,
        buffer: stored.normalizedBuffer,
      });
    }

    let workflowResult = null;
    if (!body.isDraft) {
      workflowResult = await orchestrator.handleReportSubmitted({
        reportType: 'lost',
        reportId,
        userId: req.user!.userId,
        itemName: body.itemName,
        uploadedImages,
      });
    }

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: body.isDraft ? 'LOST_REPORT_DRAFT_SAVED' : 'LOST_REPORT_CREATED',
      resourceType: 'lost_reports',
      resourceId: reportId,
      details: { reportCode, imageCount: uploadedImages.length },
      ipAddress: req.ip,
    });

    const imageMap = await getImagesForReports('lost', [reportId]);
    const reportRes = await db.query('SELECT * FROM lost_reports WHERE id = $1', [reportId]);

    res.status(201).json({
      success: true,
      data: {
        report: { ...reportRes.rows[0], images: imageMap.get(reportId) || [] },
        workflow: workflowResult,
      },
    });
  })
);

lostRouter.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (!isAdmin || req.query.mine === 'true') {
      params.push(req.user!.userId);
      conditions.push(`lr.user_id = $${params.length}`);
    }

    if (req.query.search) {
      const q = `%${String(req.query.search).trim()}%`;
      params.push(q);
      const p = `$${params.length}`;
      conditions.push(
        `(lr.item_name ILIKE ${p} OR lr.description ILIKE ${p} OR lr.brand ILIKE ${p} OR lr.color ILIKE ${p} OR lr.last_known_location ILIKE ${p} OR lr.report_code ILIKE ${p})`
      );
    }

    if (req.query.categoryId) {
      params.push(String(req.query.categoryId));
      conditions.push(`lr.category_id = $${params.length}`);
    }

    if (req.query.status) {
      params.push(String(req.query.status));
      conditions.push(`lr.status = $${params.length}`);
    }

    if (req.query.location) {
      params.push(`%${String(req.query.location).trim()}%`);
      conditions.push(`(lr.last_known_location ILIKE $${params.length} OR lr.building_block ILIKE $${params.length})`);
    }

    if (req.query.dateFrom) {
      params.push(String(req.query.dateFrom));
      conditions.push(`lr.date_lost >= $${params.length}`);
    }

    if (req.query.dateTo) {
      params.push(String(req.query.dateTo));
      conditions.push(`lr.date_lost <= $${params.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortOrder = req.query.sort === 'oldest' ? 'ASC' : 'DESC';

    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM lost_reports lr ${whereSql}`,
      params
    );
    const total = Number(countRes.rows[0]?.count || 0);

    params.push(limit, offset);
    const rowsRes = await db.query<Record<string, unknown> & { id: string }>(
      `SELECT lr.*, c.name AS category_name, p.full_name AS reporter_name
       FROM lost_reports lr
       JOIN categories c ON c.id = lr.category_id
       JOIN profiles p ON p.user_id = lr.user_id
       ${whereSql}
       ORDER BY lr.created_at ${sortOrder}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const imageMap = await getImagesForReports(
      'lost',
      rowsRes.rows.map((r) => r.id)
    );

    const items = rowsRes.rows.map((r) => ({
      id: r.id,
      reportCode: r.report_code,
      userId: r.user_id,
      reporterName: r.reporter_name,
      categoryId: r.category_id,
      categoryName: r.category_name,
      itemName: r.item_name,
      description: r.description,
      brand: r.brand,
      color: r.color,
      distinctiveFeatures: r.distinctive_features,
      dateLost: r.date_lost,
      timeLost: r.time_lost,
      lastKnownLocation: r.last_known_location,
      buildingBlock: r.building_block,
      contactPreference: r.contact_preference,
      status: r.status,
      isDraft: r.is_draft,
      isFlagged: r.is_flagged,
      aiNormalizedSummary: r.ai_normalized_summary,
      images: imageMap.get(r.id) || [],
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({
      success: true,
      data: {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    });
  })
);

lostRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const resRow = await db.query<Record<string, unknown> & { id: string; user_id: string }>(
      `SELECT lr.*, c.name AS category_name, p.full_name AS reporter_name
       FROM lost_reports lr
       JOIN categories c ON c.id = lr.category_id
       JOIN profiles p ON p.user_id = lr.user_id
       WHERE lr.id = $1`,
      [req.params.id]
    );
    const report = resRow.rows[0];
    if (!report) throw new AppError('Lost report not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (report.user_id !== req.user!.userId && !isAdmin) {
      throw new AppError('You do not have access to this lost report.', 403, 'FORBIDDEN');
    }

    const imageMap = await getImagesForReports('lost', [report.id]);
    res.json({
      success: true,
      data: {
        report: {
          id: report.id,
          reportCode: report.report_code,
          userId: report.user_id,
          reporterName: report.reporter_name,
          categoryId: report.category_id,
          categoryName: report.category_name,
          itemName: report.item_name,
          description: report.description,
          brand: report.brand,
          color: report.color,
          distinctiveFeatures: report.distinctive_features,
          dateLost: report.date_lost,
          timeLost: report.time_lost,
          lastKnownLocation: report.last_known_location,
          buildingBlock: report.building_block,
          contactPreference: report.contact_preference,
          status: report.status,
          isDraft: report.is_draft,
          aiNormalizedSummary: report.ai_normalized_summary,
          aiExtractedAttributes: report.ai_extracted_attributes,
          images: imageMap.get(report.id) || [],
          createdAt: report.created_at,
          updatedAt: report.updated_at,
        },
      },
    });
  })
);

lostRouter.put(
  '/:id',
  requireAuth,
  validateBody(updateLostReportSchema),
  asyncHandler(async (req, res) => {
    const existing = await db.query<{ id: string; user_id: string; status: string; is_draft: boolean; item_name: string }>(
      'SELECT id, user_id, status, is_draft, item_name FROM lost_reports WHERE id = $1',
      [req.params.id]
    );
    const row = existing.rows[0];
    if (!row) throw new AppError('Lost report not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (row.user_id !== req.user!.userId && !isAdmin) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    if (['RECOVERED', 'CLOSED', 'WITHDRAWN'].includes(row.status) && !isAdmin) {
      throw new AppError('Completed or withdrawn reports cannot be edited.', 400, 'INVALID_STATE');
    }

    const u = req.body;
    const nextIsDraft = u.isDraft !== undefined ? Boolean(u.isDraft) : row.is_draft;
    let nextStatus = u.status || row.status;
    if (row.status === 'DRAFT' && nextIsDraft === false && !u.status) {
      nextStatus = 'LOST_REPORTED';
    }

    await db.query(
      `UPDATE lost_reports
       SET category_id = COALESCE($1, category_id),
           item_name = COALESCE($2, item_name),
           description = COALESCE($3, description),
           brand = COALESCE($4, brand),
           color = COALESCE($5, color),
           distinctive_features = COALESCE($6, distinctive_features),
           date_lost = COALESCE($7, date_lost),
           time_lost = COALESCE($8, time_lost),
           last_known_location = COALESCE($9, last_known_location),
           building_block = COALESCE($10, building_block),
           contact_preference = COALESCE($11, contact_preference),
           is_draft = $12,
           status = $13,
           updated_at = NOW()
       WHERE id = $14`,
      [
        u.categoryId ?? null,
        u.itemName ? stripHtml(u.itemName) : null,
        u.description ? stripHtml(u.description) : null,
        u.brand === undefined ? null : u.brand ? stripHtml(u.brand) : null,
        u.color ? stripHtml(u.color) : null,
        u.distinctiveFeatures === undefined ? null : u.distinctiveFeatures ? stripHtml(u.distinctiveFeatures) : null,
        u.dateLost ?? null,
        u.timeLost === undefined ? null : u.timeLost,
        u.lastKnownLocation ? stripHtml(u.lastKnownLocation) : null,
        u.buildingBlock === undefined ? null : u.buildingBlock ? stripHtml(u.buildingBlock) : null,
        u.contactPreference ?? null,
        nextIsDraft,
        nextStatus,
        row.id,
      ]
    );

    if (!nextIsDraft && !['WITHDRAWN', 'CLOSED'].includes(nextStatus)) {
      await orchestrator.handleReportSubmitted({
        reportType: 'lost',
        reportId: row.id,
        userId: row.user_id,
        itemName: u.itemName || row.item_name,
        uploadedImages: [],
        idempotencyNonce: `update-${Date.now()}`,
      });
    }

    const updated = await db.query('SELECT * FROM lost_reports WHERE id = $1', [row.id]);
    res.json({ success: true, data: { report: updated.rows[0] } });
  })
);

lostRouter.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existing = await db.query<{ id: string; user_id: string; status: string }>(
      'SELECT id, user_id, status FROM lost_reports WHERE id = $1',
      [req.params.id]
    );
    const row = existing.rows[0];
    if (!row) throw new AppError('Lost report not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (row.user_id !== req.user!.userId && !isAdmin) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const images = await db.query<{ storage_provider: string; storage_path: string }>(
      'SELECT storage_provider, storage_path FROM item_images WHERE lost_report_id = $1',
      [row.id]
    );
    for (const img of images.rows) {
      await deleteStoredImage(img.storage_provider, img.storage_path);
    }

    await db.query('DELETE FROM lost_reports WHERE id = $1', [row.id]);
    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'LOST_REPORT_DELETED',
      resourceType: 'lost_reports',
      resourceId: row.id,
    });

    res.json({ success: true, message: 'Lost report deleted.' });
  })
);
