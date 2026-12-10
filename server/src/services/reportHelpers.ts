import crypto from 'crypto';
import multer from 'multer';
import { db } from '../db/database.js';
import { AppError } from '../utils/errors.js';

export const imageUploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB per file
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      cb(new AppError('Only JPEG, PNG, and WEBP images are allowed.', 400, 'INVALID_MIME_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function generateReportCode(prefix: 'LOST' | 'FOUND'): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${suffix}`;
}

export async function getImagesForReports(reportType: 'lost' | 'found', reportIds: string[]) {
  if (reportIds.length === 0) return new Map<string, unknown[]>();
  const col = reportType === 'lost' ? 'ii.lost_report_id' : 'ii.found_report_id';

  const res = await db.query<{
    id: string;
    report_id: string;
    public_url: string;
    original_filename: string;
    mime_type: string;
    width: number | null;
    height: number | null;
    is_primary: boolean;
    analysis: Record<string, unknown> | null;
  }>(
    `SELECT ii.id, ${col} AS report_id, ii.public_url, ii.original_filename,
            ii.mime_type, ii.width, ii.height, ii.is_primary,
            CASE WHEN ia.id IS NOT NULL THEN json_build_object(
              'provider', ia.provider,
              'modelName', ia.model_name,
              'aiProcessed', ia.ai_processed,
              'fallbackUsed', ia.fallback_used,
              'detectedCategory', ia.detected_category,
              'detectedItemType', ia.detected_item_type,
              'primaryColor', ia.primary_color,
              'secondaryColors', ia.secondary_colors,
              'visibleBrand', ia.visible_brand,
              'distinctiveVisualFeatures', ia.distinctive_visual_features,
              'structuredDescription', ia.structured_description,
              'confidenceScore', ia.confidence_score,
              'uncertaintyNotes', ia.uncertainty_notes
            ) ELSE NULL END AS analysis
     FROM item_images ii
     LEFT JOIN image_analysis ia ON ia.image_id = ii.id
     WHERE ${col} = ANY($1::uuid[])
     ORDER BY ii.is_primary DESC, ii.created_at ASC`,
    [reportIds]
  );

  const map = new Map<string, unknown[]>();
  for (const row of res.rows) {
    const list = map.get(row.report_id) || [];
    list.push({
      id: row.id,
      publicUrl: row.public_url,
      originalFilename: row.original_filename,
      mimeType: row.mime_type,
      width: row.width,
      height: row.height,
      isPrimary: row.is_primary,
      analysis: row.analysis,
    });
    map.set(row.report_id, list);
  }
  return map;
}
