/**
 * Sanitizes text to prevent XSS and redacts sensitive identifiers (serial numbers,
 * ID card digits, emails, phone numbers) from public views, logs, and AI prompts.
 */
export function stripHtml(input: string): string {
  return input.replace(/<[^>]*>?/gm, '').trim();
}

export function redactSensitivePatterns(text: string | null | undefined): string {
  if (!text) return '';
  return text
    // Redact long digit sequences (IDs, SSN-like, card numbers, serial numbers >= 6 chars)
    .replace(/\b[A-Z0-9]{2,4}[- ]?\d{5,12}\b/gi, '[REDACTED-ID]')
    .replace(/\b\d{6,16}\b/g, '[REDACTED-NUM]')
    // Redact email addresses
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    // Redact phone numbers
    .replace(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g, '[REDACTED-PHONE]');
}

export interface FoundReportRow {
  id: string;
  report_code: string;
  user_id: string;
  category_id: string;
  category_name?: string;
  item_name: string;
  description: string;
  brand: string | null;
  color: string;
  date_found: string;
  time_found: string | null;
  found_location: string;
  building_block: string | null;
  custody_location: string;
  additional_observations?: string | null;
  is_anonymous_to_public: boolean;
  status: string;
  is_flagged?: boolean;
  ai_normalized_summary?: string | null;
  ai_extracted_attributes?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  finder_name?: string;
  images?: unknown[];
}

export function sanitizeFoundReportForViewer(
  report: FoundReportRow,
  viewer?: { userId: string; role: string } | null
): Record<string, unknown> {
  const isOwner = viewer && viewer.userId === report.user_id;
  const isAdmin = viewer && (viewer.role === 'admin' || viewer.role === 'super_admin');

  const base = {
    id: report.id,
    reportCode: report.report_code,
    categoryId: report.category_id,
    categoryName: report.category_name,
    itemName: report.item_name,
    description: isOwner || isAdmin ? report.description : redactSensitivePatterns(report.description),
    brand: report.brand,
    color: report.color,
    dateFound: report.date_found,
    timeFound: report.time_found,
    foundLocation: report.found_location,
    buildingBlock: report.building_block,
    custodyLocation: isOwner || isAdmin ? report.custody_location : 'Verified Custody (Released upon ownership confirmation)',
    isAnonymousToPublic: report.is_anonymous_to_public,
    finderDisplayName:
      report.is_anonymous_to_public && !isOwner && !isAdmin
        ? 'Anonymous Finder (Admin Custody)'
        : report.finder_name || 'Registered Finder',
    status: report.status,
    aiNormalizedSummary: report.ai_normalized_summary || null,
    images: report.images || [],
    createdAt: report.created_at,
    updatedAt: report.updated_at,
  };

  if (isOwner || isAdmin) {
    return {
      ...base,
      userId: report.user_id,
      additionalObservations: report.additional_observations ?? null,
      isFlagged: report.is_flagged ?? false,
      aiExtractedAttributes: report.ai_extracted_attributes ?? {},
    };
  }

  // Never expose additional_observations or sensitive fields to non-owners/public
  return base;
}
