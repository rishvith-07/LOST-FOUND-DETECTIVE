import { Router } from 'express';
import { z } from 'zod';
import { getAIProviderStatus } from '../ai/providerManager.js';
import { db } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../services/auditService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole('admin', 'super_admin'));

adminRouter.get(
  '/dashboard',
  asyncHandler(async (_req, res) => {
    const [
      usersCount,
      lostCount,
      foundCount,
      matchesCount,
      recoveredCount,
      pendingVerifyCount,
      disputedCount,
      agentStats,
    ] = await Promise.all([
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users WHERE deleted_at IS NULL'),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM lost_reports WHERE is_draft = FALSE'),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM found_reports'),
      db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM potential_matches'),
      db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM recovery_requests WHERE status IN ('RECOVERED', 'CLOSED')"),
      db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM potential_matches WHERE status IN ('VERIFICATION_PENDING', 'VERIFICATION_IN_PROGRESS', 'ADMIN_REVIEW_REQUIRED')"),
      db.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM disputes WHERE status IN ('OPEN', 'UNDER_REVIEW')"),
      db.query<{ total: string; completed: string; failed: string; fallback_count: string }>(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE status = 'completed')::text AS completed,
                COUNT(*) FILTER (WHERE status = 'failed')::text AS failed,
                COUNT(*) FILTER (WHERE fallback_used = TRUE)::text AS fallback_count
         FROM agent_executions`
      ),
    ]);

    res.json({
      success: true,
      data: {
        kpis: {
          totalUsers: Number(usersCount.rows[0]?.count || 0),
          totalLostReports: Number(lostCount.rows[0]?.count || 0),
          totalFoundReports: Number(foundCount.rows[0]?.count || 0),
          totalMatches: Number(matchesCount.rows[0]?.count || 0),
          successfulRecoveries: Number(recoveredCount.rows[0]?.count || 0),
          pendingVerifications: Number(pendingVerifyCount.rows[0]?.count || 0),
          openDisputes: Number(disputedCount.rows[0]?.count || 0),
        },
        aiStats: {
          totalExecutions: Number(agentStats.rows[0]?.total || 0),
          completedExecutions: Number(agentStats.rows[0]?.completed || 0),
          failedExecutions: Number(agentStats.rows[0]?.failed || 0),
          fallbackExecutions: Number(agentStats.rows[0]?.fallback_count || 0),
          providerStatus: getAIProviderStatus(),
        },
      },
    });
  })
);

adminRouter.get(
  '/users',
  asyncHandler(async (_req, res) => {
    const resUsers = await db.query(
      `SELECT u.id, u.email, r.name AS role, r.display_name AS role_display,
              p.full_name, p.phone, p.organization, p.department,
              u.is_email_verified, u.is_active, u.is_suspended, u.suspension_reason,
              u.last_login_at, u.created_at
       FROM users u
       JOIN roles r ON r.id = u.role_id
       JOIN profiles p ON p.user_id = u.id
       WHERE u.deleted_at IS NULL
       ORDER BY u.created_at DESC`
    );
    res.json({ success: true, data: { users: resUsers.rows } });
  })
);

const userStatusSchema = z.object({
  isSuspended: z.boolean(),
  suspensionReason: z.string().trim().max(300).optional().nullable(),
});

adminRouter.put(
  '/users/:id/status',
  validateBody(userStatusSchema),
  asyncHandler(async (req, res) => {
    if (req.params.id === req.user!.userId) {
      throw new AppError('You cannot suspend your own account.', 400, 'SELF_ACTION_BLOCKED');
    }

    const target = await db.query<{ role_name: string }>(
      `SELECT r.name AS role_name FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
      [req.params.id]
    );
    if (target.rows.length === 0) throw new AppError('User not found.', 404, 'NOT_FOUND');

    if (target.rows[0].role_name === 'super_admin' && req.user!.role !== 'super_admin') {
      throw new AppError('Only a Super Admin can modify a Super Admin account.', 403, 'FORBIDDEN');
    }

    await db.query(
      `UPDATE users SET is_suspended = $1, suspension_reason = $2, updated_at = NOW() WHERE id = $3`,
      [req.body.isSuspended, req.body.suspensionReason || null, req.params.id]
    );

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: req.body.isSuspended ? 'USER_SUSPENDED' : 'USER_REACTIVATED',
      resourceType: 'users',
      resourceId: String(req.params.id),
      details: { reason: req.body.suspensionReason },
    });

    res.json({ success: true, message: 'User status updated.' });
  })
);

const userRoleSchema = z.object({
  role: z.enum(['student', 'finder', 'admin', 'super_admin']),
});

adminRouter.put(
  '/users/:id/role',
  requireRole('super_admin'),
  validateBody(userRoleSchema),
  asyncHandler(async (req, res) => {
    const roleRes = await db.query<{ id: string }>('SELECT id FROM roles WHERE name = $1', [req.body.role]);
    const roleId = roleRes.rows[0]?.id;
    if (!roleId) throw new AppError('Invalid role.', 400, 'INVALID_ROLE');

    await db.query('UPDATE users SET role_id = $1, updated_at = NOW() WHERE id = $2', [roleId, req.params.id]);

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'USER_ROLE_CHANGED',
      resourceType: 'users',
      resourceId: String(req.params.id),
      details: { newRole: req.body.role },
    });

    res.json({ success: true, message: `User role updated to ${req.body.role}.` });
  })
);

adminRouter.get(
  '/reports',
  asyncHandler(async (_req, res) => {
    const [lost, found] = await Promise.all([
      db.query(
        `SELECT lr.*, c.name AS category_name, p.full_name AS reporter_name, 'lost' AS report_type
         FROM lost_reports lr
         JOIN categories c ON c.id = lr.category_id
         JOIN profiles p ON p.user_id = lr.user_id
         ORDER BY lr.created_at DESC LIMIT 100`
      ),
      db.query(
        `SELECT fr.*, c.name AS category_name, p.full_name AS reporter_name, 'found' AS report_type
         FROM found_reports fr
         JOIN categories c ON c.id = fr.category_id
         JOIN profiles p ON p.user_id = fr.user_id
         ORDER BY fr.created_at DESC LIMIT 100`
      ),
    ]);

    res.json({
      success: true,
      data: {
        lostReports: lost.rows,
        foundReports: found.rows,
      },
    });
  })
);

const flagSchema = z.object({
  isFlagged: z.boolean(),
  flagReason: z.string().trim().max(300).optional().nullable(),
});

adminRouter.put(
  '/reports/:type/:id/flag',
  validateBody(flagSchema),
  asyncHandler(async (req, res) => {
    const table = req.params.type === 'lost' ? 'lost_reports' : req.params.type === 'found' ? 'found_reports' : null;
    if (!table) throw new AppError('Invalid report type.', 400, 'INVALID_TYPE');

    await db.query(`UPDATE ${table} SET is_flagged = $1, flag_reason = $2, updated_at = NOW() WHERE id = $3`, [
      req.body.isFlagged,
      req.body.flagReason || null,
      req.params.id,
    ]);

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: req.body.isFlagged ? 'REPORT_FLAGGED' : 'REPORT_UNFLAGGED',
      resourceType: table,
      resourceId: String(req.params.id),
      details: { flagReason: req.body.flagReason },
    });

    res.json({ success: true, message: 'Report flag status updated.' });
  })
);

adminRouter.get(
  '/agents',
  asyncHandler(async (_req, res) => {
    const [executions, events] = await Promise.all([
      db.query('SELECT * FROM agent_executions ORDER BY created_at DESC LIMIT 100'),
      db.query('SELECT * FROM workflow_events ORDER BY created_at DESC LIMIT 50'),
    ]);
    res.json({
      success: true,
      data: {
        executions: executions.rows,
        workflowEvents: events.rows,
      },
    });
  })
);

adminRouter.get(
  '/analytics',
  asyncHandler(async (_req, res) => {
    const [byCategory, byStatus, matchDistribution] = await Promise.all([
      db.query(
        `SELECT c.name,
                COUNT(DISTINCT lr.id)::int AS lost_count,
                COUNT(DISTINCT fr.id)::int AS found_count
         FROM categories c
         LEFT JOIN lost_reports lr ON lr.category_id = c.id AND lr.is_draft = FALSE
         LEFT JOIN found_reports fr ON fr.category_id = c.id
         GROUP BY c.id, c.name
         ORDER BY (COUNT(DISTINCT lr.id) + COUNT(DISTINCT fr.id)) DESC`
      ),
      db.query(
        `SELECT status, COUNT(*)::int AS count
         FROM potential_matches
         GROUP BY status`
      ),
      db.query(
        `SELECT confidence_tier AS tier, COUNT(*)::int AS count
         FROM potential_matches
         GROUP BY confidence_tier`
      ),
    ]);

    res.json({
      success: true,
      data: {
        byCategory: byCategory.rows,
        matchStatusBreakdown: byStatus.rows,
        confidenceTierBreakdown: matchDistribution.rows,
      },
    });
  })
);

adminRouter.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 100)));
    const logs = await db.query(
      `SELECT al.*, p.full_name AS actor_name, u.email AS actor_email
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_user_id
       LEFT JOIN profiles p ON p.user_id = al.actor_user_id
       ORDER BY al.created_at DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ success: true, data: { logs: logs.rows } });
  })
);

adminRouter.get(
  '/disputes',
  asyncHandler(async (_req, res) => {
    const disputes = await db.query(
      `SELECT d.*, p.full_name AS raised_by_name, pm.overall_score
       FROM disputes d
       JOIN profiles p ON p.user_id = d.raised_by_user_id
       JOIN potential_matches pm ON pm.id = d.match_id
       ORDER BY d.created_at DESC`
    );
    res.json({ success: true, data: { disputes: disputes.rows } });
  })
);

const resolveDisputeSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'RESOLVED_CLAIMANT', 'RESOLVED_FINDER', 'DISMISSED']),
  resolutionNotes: z.string().trim().min(5).max(1000),
});

adminRouter.put(
  '/disputes/:id',
  validateBody(resolveDisputeSchema),
  asyncHandler(async (req, res) => {
    await db.query(
      `UPDATE disputes
       SET status = $1, resolution_notes = $2, resolved_by_admin_id = $3, resolved_at = NOW(), updated_at = NOW()
       WHERE id = $4`,
      [req.body.status, req.body.resolutionNotes, req.user!.userId, req.params.id]
    );

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'DISPUTE_UPDATED',
      resourceType: 'disputes',
      resourceId: String(req.params.id),
      details: req.body,
    });

    res.json({ success: true, message: 'Dispute updated.' });
  })
);

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(50).optional(),
});

adminRouter.post(
  '/categories',
  validateBody(createCategorySchema),
  asyncHandler(async (req, res) => {
    const inserted = await db.query(
      `INSERT INTO categories (name, slug, description, icon)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [req.body.name, req.body.slug, req.body.description || null, req.body.icon || 'Package']
    );
    res.status(201).json({ success: true, data: { category: inserted.rows[0] } });
  })
);

adminRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await db.query('SELECT * FROM system_settings ORDER BY setting_key ASC');
    res.json({
      success: true,
      data: {
        settings: settings.rows,
        aiProviderStatus: getAIProviderStatus(),
      },
    });
  })
);

adminRouter.put(
  '/settings/:key',
  requireRole('super_admin'),
  asyncHandler(async (req, res) => {
    const value = req.body?.value;
    if (!value || typeof value !== 'object') {
      throw new AppError('Setting value must be a valid JSON object.', 400, 'INVALID_SETTING_VALUE');
    }

    await db.query(
      `UPDATE system_settings
       SET setting_value = $1::jsonb, updated_by = $2, updated_at = NOW()
       WHERE setting_key = $3`,
      [JSON.stringify(value), req.user!.userId, req.params.key]
    );

    await recordAuditLog({
      actorUserId: req.user!.userId,
      actorRole: req.user!.role,
      action: 'SYSTEM_SETTING_UPDATED',
      resourceType: 'system_settings',
      details: { key: req.params.key, value },
    });

    res.json({ success: true, message: `Setting ${req.params.key} updated.` });
  })
);
