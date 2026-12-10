import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import { getAIProviderStatus } from '../ai/providerManager.js';
import { env } from '../config/env.js';
import { db } from '../db/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { sanitizeFoundReportForViewer, type FoundReportRow } from '../utils/sanitize.js';

export const publicRouter = Router();

publicRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    await db.query('SELECT 1');
    res.json({
      success: true,
      data: {
        status: 'healthy',
        dbDriver: db.getDriver(),
        aiProviders: getAIProviderStatus(),
        timestamp: new Date().toISOString(),
      },
    });
  })
);

publicRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const cats = await db.query(
      'SELECT id, name, slug, description, icon, sort_order FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC, name ASC'
    );
    res.json({ success: true, data: { categories: cats.rows } });
  })
);

publicRouter.get(
  '/dashboard/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const uid = req.user!.userId;
    const [lostCount, foundCount, matchesCount, pendingVerifyCount, recoveredCount] = await Promise.all([
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM lost_reports WHERE user_id = $1 AND is_draft = FALSE', [uid]),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM found_reports WHERE user_id = $1', [uid]),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM potential_matches pm
         JOIN lost_reports lr ON lr.id = pm.lost_report_id
         JOIN found_reports fr ON fr.id = pm.found_report_id
         WHERE (lr.user_id = $1 OR fr.user_id = $1) AND pm.status NOT IN ('REJECTED', 'CLOSED')`,
        [uid]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM potential_matches pm
         JOIN lost_reports lr ON lr.id = pm.lost_report_id
         WHERE lr.user_id = $1 AND pm.status IN ('VERIFICATION_PENDING', 'VERIFICATION_IN_PROGRESS', 'ADMIN_REVIEW_REQUIRED')`,
        [uid]
      ),
      db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM recovery_requests
         WHERE (claimant_user_id = $1 OR finder_user_id = $1) AND status IN ('RECOVERED', 'CLOSED')`,
        [uid]
      ),
    ]);

    res.json({
      success: true,
      data: {
        totalLostReports: Number(lostCount.rows[0]?.count || 0),
        totalFoundReports: Number(foundCount.rows[0]?.count || 0),
        potentialMatches: Number(matchesCount.rows[0]?.count || 0),
        pendingVerification: Number(pendingVerifyCount.rows[0]?.count || 0),
        recoveredItems: Number(recoveredCount.rows[0]?.count || 0),
      },
    });
  })
);

publicRouter.get(
  '/search',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ success: true, data: { foundReports: [], lostReports: [] } });
      return;
    }

    const pattern = `%${q}%`;
    const foundRes = await db.query<FoundReportRow>(
      `SELECT fr.*, c.name AS category_name, p.full_name AS finder_name
       FROM found_reports fr
       JOIN categories c ON c.id = fr.category_id
       JOIN profiles p ON p.user_id = fr.user_id
       WHERE fr.status NOT IN ('REJECTED', 'WITHDRAWN')
         AND (fr.item_name ILIKE $1 OR fr.description ILIKE $1 OR fr.brand ILIKE $1 OR fr.color ILIKE $1 OR fr.found_location ILIKE $1 OR fr.report_code ILIKE $1 OR c.name ILIKE $1)
       ORDER BY fr.created_at DESC
       LIMIT 20`,
      [pattern]
    );

    const foundReports = foundRes.rows.map((r) => sanitizeFoundReportForViewer(r, req.user));

    let lostReports: unknown[] = [];
    if (req.user) {
      const isAdmin = req.user.role === 'admin' || req.user.role === 'super_admin';
      const lostRes = await db.query(
        `SELECT lr.id, lr.report_code, lr.item_name, lr.color, lr.brand, lr.last_known_location, lr.date_lost, lr.status, c.name AS category_name
         FROM lost_reports lr
         JOIN categories c ON c.id = lr.category_id
         WHERE (${isAdmin ? 'TRUE' : 'lr.user_id = $2'})
           AND (lr.item_name ILIKE $1 OR lr.description ILIKE $1 OR lr.brand ILIKE $1 OR lr.color ILIKE $1 OR lr.last_known_location ILIKE $1 OR lr.report_code ILIKE $1 OR c.name ILIKE $1)
         ORDER BY lr.created_at DESC
         LIMIT 20`,
        isAdmin ? [pattern] : [pattern, req.user.userId]
      );
      lostReports = lostRes.rows;
    }

    res.json({ success: true, data: { foundReports, lostReports } });
  })
);

// Secure local upload serving (with path traversal prevention)
publicRouter.get('/uploads/*', (req, res, next) => {
  const relPath = req.path.replace(/^\/uploads\//, '');
  if (!relPath || relPath === req.path) {
    next(new AppError('File path required.', 400, 'BAD_REQUEST'));
    return;
  }

  const baseDir = path.resolve(env.uploadDir);
  const fullPath = path.resolve(baseDir, relPath);
  if (!fullPath.startsWith(baseDir) || !fs.existsSync(fullPath)) {
    next(new AppError('Image not found.', 404, 'NOT_FOUND'));
    return;
  }

  res.sendFile(fullPath);
});
