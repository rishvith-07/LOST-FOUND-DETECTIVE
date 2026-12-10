import { Router } from 'express';
import { orchestrator } from '../agents/orchestrator.js';
import { db } from '../db/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { createFoundReportSchema, updateFoundReportSchema } from '../schemas/reportSchemas.js';
import { recordAuditLog } from '../services/auditService.js';
import {
  generateReportCode,
  getImagesForReports,
  imageUploadMiddleware,
} from '../services/reportHelpers.js';
import { deleteStoredImage, validateAndStoreImage } from '../services/storageService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { type FoundReportRow, sanitizeFoundReportForViewer, stripHtml } from '../utils/sanitize.js';

export const foundRouter = Router();

foundRouter.post(
  '/',
  requireAuth,
  imageUploadMiddleware.array('images', 5),
  validateBody(createFoundReportSchema),
  asyncHandler(async (req, res) => {
    const body = req.body;
    const catCheck = await db.query<{ id: string }>('SELECT id FROM categories WHERE id = $1 AND is_active = TRUE', [
      body.categoryId,
    ]);
    if (catCheck.rows.length === 0) {
      throw new AppError('Invalid or inactive category selected.', 400, 'INVALID_CATEGORY');
    }

    const reportCode = generateReportCode('FOUND');

    const inserted = await db.query<{ id: string }>(
      `INSERT INTO found_reports (
        report_code, user_id, category_id, item_name, description, brand, color,
        date_found, time_found, found_location, building_block, latitude, longitude,
        custody_location, additional_observations, is_anonymous_to_public, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, 'FOUND_REPORTED')
      RETURNING id`,
      [
        reportCode,
        req.user!.userId,
        body.categoryId,
        stripHtml(body.itemName),
        stripHtml(body.description),
        body.brand ? stripHtml(body.brand) : null,
        stripHtml(body.color),
        body.dateFound,
        body.timeFound || null,
        stripHtml(body.foundLocation),
        body.buildingBlock ? stripHtml(body.buildingBlock) : null,
        body.latitude ?? null,
        body.longitude ?? null,
        stripHtml(body.custodyLocation),
        body.additionalObservations ? stripHtml(body.additionalObservations) : null,
        Boolean(body.isAnonymousToPublic),
      ]
    );
    const reportId = inserted.rows[0].id;

    const files = (req.files as Express.Multer.File[]) || [];
    const uploadedImages: Array<{ imageId: string; mimeType: string; buffer: Buffer }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const stored = await validateAndStoreImage(f, 'found', reportId);
      const imgInsert = await db.query<{ id: string }>(
        `INSERT INTO item_images (
          report_type, found_report_id, storage_provider, storage_path, public_url,
          original_filename, mime_type, file_size_bytes, width, height, is_primary
        ) VALUES ('found', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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

    const workflowResult = await orchestrator.handleReportSubmitted({
      reportType: 'found',
      reportId,
      userId: req.user!.userId,
      itemName: body.itemName,
      uploadedImages,
    });

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'FOUND_REPORT_CREATED',
      resourceType: 'found_reports',
      resourceId: reportId,
      details: { reportCode, isAnonymous: Boolean(body.isAnonymousToPublic), imageCount: uploadedImages.length },
      ipAddress: req.ip,
    });

    const imageMap = await getImagesForReports('found', [reportId]);
    const reportRes = await db.query<FoundReportRow>(
      `SELECT fr.*, c.name AS category_name, p.full_name AS finder_name
       FROM found_reports fr
       JOIN categories c ON c.id = fr.category_id
       JOIN profiles p ON p.user_id = fr.user_id
       WHERE fr.id = $1`,
      [reportId]
    );

    const sanitized = sanitizeFoundReportForViewer(
      { ...reportRes.rows[0], images: imageMap.get(reportId) || [] },
      req.user
    );

    res.status(201).json({
      success: true,
      data: {
        report: sanitized,
        workflow: workflowResult,
      },
    });
  })
);

foundRouter.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    const isAdmin = req.user && (req.user.role === 'admin' || req.user.role === 'super_admin');

    if (req.query.mine === 'true') {
      if (!req.user) throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
      params.push(req.user.userId);
      conditions.push(`fr.user_id = $${params.length}`);
    } else if (!isAdmin) {
      conditions.push("fr.status NOT IN ('REJECTED', 'WITHDRAWN')");
    }

    if (req.query.search) {
      const q = `%${String(req.query.search).trim()}%`;
      params.push(q);
      const p = `$${params.length}`;
      conditions.push(
        `(fr.item_name ILIKE ${p} OR fr.description ILIKE ${p} OR fr.brand ILIKE ${p} OR fr.color ILIKE ${p} OR fr.found_location ILIKE ${p} OR fr.report_code ILIKE ${p})`
      );
    }

    if (req.query.categoryId) {
      params.push(String(req.query.categoryId));
      conditions.push(`fr.category_id = $${params.length}`);
    }

    if (req.query.status) {
      params.push(String(req.query.status));
      conditions.push(`fr.status = $${params.length}`);
    }

    if (req.query.location) {
      params.push(`%${String(req.query.location).trim()}%`);
      conditions.push(`(fr.found_location ILIKE $${params.length} OR fr.building_block ILIKE $${params.length})`);
    }

    if (req.query.dateFrom) {
      params.push(String(req.query.dateFrom));
      conditions.push(`fr.date_found >= $${params.length}`);
    }

    if (req.query.dateTo) {
      params.push(String(req.query.dateTo));
      conditions.push(`fr.date_found <= $${params.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortOrder = req.query.sort === 'oldest' ? 'ASC' : 'DESC';

    const countRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM found_reports fr ${whereSql}`,
      params
    );
    const total = Number(countRes.rows[0]?.count || 0);

    params.push(limit, offset);
    const rowsRes = await db.query<FoundReportRow>(
      `SELECT fr.*, c.name AS category_name, p.full_name AS finder_name
       FROM found_reports fr
       JOIN categories c ON c.id = fr.category_id
       JOIN profiles p ON p.user_id = fr.user_id
       ${whereSql}
       ORDER BY fr.created_at ${sortOrder}
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const imageMap = await getImagesForReports(
      'found',
      rowsRes.rows.map((r) => r.id)
    );

    const items = rowsRes.rows.map((row) =>
      sanitizeFoundReportForViewer({ ...row, images: imageMap.get(row.id) || [] }, req.user)
    );

    res.json({
      success: true,
      data: {
        items,
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      },
    });
  })
);

foundRouter.get(
  '/:id',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const resRow = await db.query<FoundReportRow>(
      `SELECT fr.*, c.name AS category_name, p.full_name AS finder_name
       FROM found_reports fr
       JOIN categories c ON c.id = fr.category_id
       JOIN profiles p ON p.user_id = fr.user_id
       WHERE fr.id = $1`,
      [req.params.id]
    );
    const row = resRow.rows[0];
    if (!row) throw new AppError('Found report not found.', 404, 'NOT_FOUND');

    const imageMap = await getImagesForReports('found', [row.id]);
    const sanitized = sanitizeFoundReportForViewer({ ...row, images: imageMap.get(row.id) || [] }, req.user);

    res.json({ success: true, data: { report: sanitized } });
  })
);

foundRouter.put(
  '/:id',
  requireAuth,
  validateBody(updateFoundReportSchema),
  asyncHandler(async (req, res) => {
    const existing = await db.query<{ id: string; user_id: string; status: string; item_name: string }>(
      'SELECT id, user_id, status, item_name FROM found_reports WHERE id = $1',
      [req.params.id]
    );
    const row = existing.rows[0];
    if (!row) throw new AppError('Found report not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (row.user_id !== req.user!.userId && !isAdmin) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const u = req.body;
    await db.query(
      `UPDATE found_reports
       SET category_id = COALESCE($1, category_id),
           item_name = COALESCE($2, item_name),
           description = COALESCE($3, description),
           brand = COALESCE($4, brand),
           color = COALESCE($5, color),
           date_found = COALESCE($6, date_found),
           time_found = COALESCE($7, time_found),
           found_location = COALESCE($8, found_location),
           building_block = COALESCE($9, building_block),
           custody_location = COALESCE($10, custody_location),
           additional_observations = COALESCE($11, additional_observations),
           is_anonymous_to_public = COALESCE($12, is_anonymous_to_public),
           status = COALESCE($13, status),
           updated_at = NOW()
       WHERE id = $14`,
      [
        u.categoryId ?? null,
        u.itemName ? stripHtml(u.itemName) : null,
        u.description ? stripHtml(u.description) : null,
        u.brand === undefined ? null : u.brand ? stripHtml(u.brand) : null,
        u.color ? stripHtml(u.color) : null,
        u.dateFound ?? null,
        u.timeFound === undefined ? null : u.timeFound,
        u.foundLocation ? stripHtml(u.foundLocation) : null,
        u.buildingBlock === undefined ? null : u.buildingBlock ? stripHtml(u.buildingBlock) : null,
        u.custodyLocation ? stripHtml(u.custodyLocation) : null,
        u.additionalObservations === undefined
          ? null
          : u.additionalObservations
          ? stripHtml(u.additionalObservations)
          : null,
        u.isAnonymousToPublic ?? null,
        u.status ?? null,
        row.id,
      ]
    );

    if (!['WITHDRAWN', 'CLOSED', 'REJECTED'].includes(u.status || row.status)) {
      await orchestrator.handleReportSubmitted({
        reportType: 'found',
        reportId: row.id,
        userId: row.user_id,
        itemName: u.itemName || row.item_name,
        uploadedImages: [],
        idempotencyNonce: `update-${Date.now()}`,
      });
    }

    const updated = await db.query<FoundReportRow>(
      `SELECT fr.*, c.name AS category_name, p.full_name AS finder_name
       FROM found_reports fr JOIN categories c ON c.id = fr.category_id JOIN profiles p ON p.user_id = fr.user_id
       WHERE fr.id = $1`,
      [row.id]
    );
    res.json({ success: true, data: { report: sanitizeFoundReportForViewer(updated.rows[0], req.user) } });
  })
);

foundRouter.delete(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const existing = await db.query<{ id: string; user_id: string }>(
      'SELECT id, user_id FROM found_reports WHERE id = $1',
      [req.params.id]
    );
    const row = existing.rows[0];
    if (!row) throw new AppError('Found report not found.', 404, 'NOT_FOUND');

    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'super_admin';
    if (row.user_id !== req.user!.userId && !isAdmin) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const images = await db.query<{ storage_provider: string; storage_path: string }>(
      'SELECT storage_provider, storage_path FROM item_images WHERE found_report_id = $1',
      [row.id]
    );
    for (const img of images.rows) {
      await deleteStoredImage(img.storage_provider, img.storage_path);
    }

    await db.query('DELETE FROM found_reports WHERE id = $1', [row.id]);
    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'FOUND_REPORT_DELETED',
      resourceType: 'found_reports',
      resourceId: row.id,
    });

    res.json({ success: true, message: 'Found report deleted.' });
  })
);
