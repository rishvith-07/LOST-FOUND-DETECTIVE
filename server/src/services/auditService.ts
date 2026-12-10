import { db } from '../db/database.js';

export interface AuditInput {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await db.query(
      `INSERT INTO audit_logs (
        actor_user_id, actor_role, action, resource_type, resource_id, details, ip_address, user_agent
      ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [
        input.actorUserId ?? null,
        input.actorRole ?? null,
        input.action,
        input.resourceType,
        input.resourceId ?? null,
        JSON.stringify(input.details ?? {}),
        input.ipAddress ?? null,
        input.userAgent ?? null,
      ]
    );
  } catch (err) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Failed to record audit log:', err);
    }
  }
}
