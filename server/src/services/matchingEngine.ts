import { db } from '../db/database.js';
import { tokenize } from '../ai/providers/fallbackProvider.js';

export interface MatchingWeights {
  imageSimilarity: number;
  descriptionSimilarity: number;
  category: number;
  color: number;
  locationProximity: number;
  dateProximity: number;
  brandAndFeatures: number;
}

export interface MatchingThresholds {
  highPotential: number;
  possibleMatch: number;
  weakMatch: number;
  minReportScore: number;
}

export const DEFAULT_WEIGHTS: MatchingWeights = {
  imageSimilarity: 30,
  descriptionSimilarity: 20,
  category: 15,
  color: 10,
  locationProximity: 10,
  dateProximity: 10,
  brandAndFeatures: 5,
};

export const DEFAULT_THRESHOLDS: MatchingThresholds = {
  highPotential: 85,
  possibleMatch: 65,
  weakMatch: 40,
  minReportScore: 40,
};

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

const COLOR_GROUPS: Record<string, string[]> = {
  black: ['black', 'charcoal', 'ebony', 'jet', 'matte black', 'obsidian'],
  gray: ['gray', 'grey', 'silver', 'slate', 'space gray', 'graphite', 'ash'],
  white: ['white', 'ivory', 'cream', 'pearl', 'off-white'],
  blue: ['blue', 'navy', 'cobalt', 'teal', 'cyan', 'sky blue', 'indigo'],
  brown: ['brown', 'tan', 'leather', 'camel', 'chestnut', 'bronze', 'mahogany'],
  red: ['red', 'crimson', 'maroon', 'burgundy', 'scarlet'],
  green: ['green', 'olive', 'emerald', 'mint', 'forest'],
  yellow: ['yellow', 'gold', 'amber', 'mustard'],
  purple: ['purple', 'violet', 'lavender', 'plum'],
  pink: ['pink', 'rose', 'magenta'],
  orange: ['orange', 'coral', 'peach'],
};

function normalizeColorGroup(color: string): string {
  const c = color.trim().toLowerCase();
  for (const [group, synonyms] of Object.entries(COLOR_GROUPS)) {
    if (synonyms.some((s) => c.includes(s))) return group;
  }
  return c;
}

export function computeColorSimilarity(colorA: string, colorB: string): number {
  const normA = colorA.trim().toLowerCase();
  const normB = colorB.trim().toLowerCase();
  if (!normA || !normB) return 0;
  if (normA === normB) return 100;
  const groupA = normalizeColorGroup(normA);
  const groupB = normalizeColorGroup(normB);
  if (groupA === groupB) return 85;
  // Adjacent neutral shades (e.g., black & gray, gray & silver/white)
  if (
    (groupA === 'black' && groupB === 'gray') ||
    (groupA === 'gray' && groupB === 'black') ||
    (groupA === 'white' && groupB === 'gray') ||
    (groupA === 'gray' && groupB === 'white')
  ) {
    return 45;
  }
  return 0;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeLocationSimilarity(
  locA: string,
  blockA: string | null,
  latA: number | null,
  lonA: number | null,
  locB: string,
  blockB: string | null,
  latB: number | null,
  lonB: number | null
): number {
  if (latA != null && lonA != null && latB != null && lonB != null) {
    const km = haversineKm(latA, lonA, latB, lonB);
    if (km <= 0.1) return 100;
    if (km <= 0.5) return 88;
    if (km <= 1.5) return 70;
    if (km <= 5) return 45;
    return 15;
  }

  const textA = `${locA} ${blockA || ''}`.trim().toLowerCase();
  const textB = `${locB} ${blockB || ''}`.trim().toLowerCase();
  if (textA === textB) return 100;

  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  const overlap = jaccardSimilarity(tokensA, tokensB);
  if (overlap > 0) return Math.min(95, Math.round(40 + overlap * 60));

  // Same campus baseline
  return 10;
}

export function computeDateSimilarity(dateLostStr: string, dateFoundStr: string): number {
  const lostMs = new Date(dateLostStr).getTime();
  const foundMs = new Date(dateFoundStr).getTime();
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return 50;

  const diffDays = (foundMs - lostMs) / (1000 * 60 * 60 * 24);
  // Found more than 2 days BEFORE it was reported lost is unlikely (timezone slack 1 day)
  if (diffDays < -2) return 10;
  const absDays = Math.abs(diffDays);
  if (absDays <= 1) return 100;
  if (absDays <= 3) return 90;
  if (absDays <= 7) return 75;
  if (absDays <= 14) return 55;
  if (absDays <= 30) return 35;
  return 15;
}

export function classifyMatchTier(
  score: number,
  thresholds: MatchingThresholds = DEFAULT_THRESHOLDS
): 'HIGH_POTENTIAL_MATCH' | 'POSSIBLE_MATCH' | 'WEAK_MATCH' | 'LOW_RELEVANCE' {
  if (score >= thresholds.highPotential) return 'HIGH_POTENTIAL_MATCH';
  if (score >= thresholds.possibleMatch) return 'POSSIBLE_MATCH';
  if (score >= thresholds.weakMatch) return 'WEAK_MATCH';
  return 'LOW_RELEVANCE';
}

export async function getMatchingConfig(): Promise<{ weights: MatchingWeights; thresholds: MatchingThresholds }> {
  const res = await db.query<{ setting_key: string; setting_value: Record<string, number> }>(
    "SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN ('matching_weights', 'matching_thresholds')"
  );

  let weights = { ...DEFAULT_WEIGHTS };
  let thresholds = { ...DEFAULT_THRESHOLDS };

  for (const row of res.rows) {
    if (row.setting_key === 'matching_weights') {
      weights = { ...DEFAULT_WEIGHTS, ...row.setting_value } as MatchingWeights;
    } else if (row.setting_key === 'matching_thresholds') {
      thresholds = { ...DEFAULT_THRESHOLDS, ...row.setting_value } as MatchingThresholds;
    }
  }
  return { weights, thresholds };
}

interface ReportRecord {
  id: string;
  report_code: string;
  user_id: string;
  category_id: string;
  category_name: string;
  item_name: string;
  description: string;
  brand: string | null;
  color: string;
  private_details: string | null;
  report_date: string;
  location: string;
  building_block: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  text_embedding: number[] | null;
  image_embedding: number[] | null;
  image_analysis_summary: {
    detected_category?: string;
    detected_item_type?: string;
    primary_color?: string;
    visible_brand?: string;
    structured_description?: string;
  } | null;
}

async function loadLostCandidate(lostId: string): Promise<ReportRecord | null> {
  const res = await db.query<ReportRecord>(
    `SELECT lr.id, lr.report_code, lr.user_id, lr.category_id, c.name AS category_name,
            lr.item_name, lr.description, lr.brand, lr.color,
            lr.distinctive_features AS private_details,
            lr.date_lost::text AS report_date, lr.last_known_location AS location,
            lr.building_block, lr.latitude, lr.longitude, lr.status,
            (SELECT vector_data FROM item_embeddings WHERE lost_report_id = lr.id AND embedding_type = 'text' ORDER BY created_at DESC LIMIT 1) AS text_embedding,
            (SELECT vector_data FROM item_embeddings WHERE lost_report_id = lr.id AND embedding_type = 'image' ORDER BY created_at DESC LIMIT 1) AS image_embedding,
            (SELECT json_build_object('detected_category', ia.detected_category, 'detected_item_type', ia.detected_item_type, 'primary_color', ia.primary_color, 'visible_brand', ia.visible_brand, 'structured_description', ia.structured_description)
             FROM item_images ii JOIN image_analysis ia ON ia.image_id = ii.id
             WHERE ii.lost_report_id = lr.id ORDER BY ii.is_primary DESC, ii.created_at ASC LIMIT 1) AS image_analysis_summary
     FROM lost_reports lr
     JOIN categories c ON c.id = lr.category_id
     WHERE lr.id = $1`,
    [lostId]
  );
  return res.rows[0] || null;
}

async function loadFoundCandidate(foundId: string): Promise<ReportRecord | null> {
  const res = await db.query<ReportRecord>(
    `SELECT fr.id, fr.report_code, fr.user_id, fr.category_id, c.name AS category_name,
            fr.item_name, fr.description, fr.brand, fr.color,
            fr.additional_observations AS private_details,
            fr.date_found::text AS report_date, fr.found_location AS location,
            fr.building_block, fr.latitude, fr.longitude, fr.status,
            (SELECT vector_data FROM item_embeddings WHERE found_report_id = fr.id AND embedding_type = 'text' ORDER BY created_at DESC LIMIT 1) AS text_embedding,
            (SELECT vector_data FROM item_embeddings WHERE found_report_id = fr.id AND embedding_type = 'image' ORDER BY created_at DESC LIMIT 1) AS image_embedding,
            (SELECT json_build_object('detected_category', ia.detected_category, 'detected_item_type', ia.detected_item_type, 'primary_color', ia.primary_color, 'visible_brand', ia.visible_brand, 'structured_description', ia.structured_description)
             FROM item_images ii JOIN image_analysis ia ON ia.image_id = ii.id
             WHERE ii.found_report_id = fr.id ORDER BY ii.is_primary DESC, ii.created_at ASC LIMIT 1) AS image_analysis_summary
     FROM found_reports fr
     JOIN categories c ON c.id = fr.category_id
     WHERE fr.id = $1`,
    [foundId]
  );
  return res.rows[0] || null;
}

const COLOR_WORDS_FOR_NAME = new Set([
  'black', 'blue', 'navy', 'brown', 'grey', 'gray', 'silver', 'white', 'red',
  'green', 'purple', 'gold', 'golden', 'ivory', 'charcoal', 'dark', 'light',
]);

export function scoreLostAndFoundPair(
  lost: ReportRecord,
  found: ReportRecord,
  weights: MatchingWeights,
  thresholds: MatchingThresholds
) {
  // 1. Category similarity
  let categorySimilarity = 0;
  if (lost.category_id === found.category_id) {
    categorySimilarity = 100;
  } else if (
    found.image_analysis_summary?.detected_category &&
    found.image_analysis_summary.detected_category.toLowerCase() === lost.category_name.toLowerCase()
  ) {
    categorySimilarity = 75;
  }

  // 2. Description & Item Name similarity (strip color adjectives from item_name so "Red X" doesn't match "Red Y" on name alone)
  const lostTextTokens = tokenize(`${lost.item_name} ${lost.description}`);
  const foundTextTokens = tokenize(`${found.item_name} ${found.description}`);
  const lexicalDescSim = jaccardSimilarity(lostTextTokens, foundTextTokens) * 100;
  const lostNameTokens = tokenize(lost.item_name).filter((t) => !COLOR_WORDS_FOR_NAME.has(t));
  const foundNameTokens = tokenize(found.item_name).filter((t) => !COLOR_WORDS_FOR_NAME.has(t));
  const nameOverlap = jaccardSimilarity(lostNameTokens, foundNameTokens) * 100;
  let embeddingSim = 0;
  if (lost.text_embedding && found.text_embedding && lost.text_embedding.length === found.text_embedding.length) {
    embeddingSim = cosineSimilarity(lost.text_embedding, found.text_embedding) * 100;
  }
  const descriptionSimilarity = Math.min(
    100,
    Math.round(
      embeddingSim > 0
        ? embeddingSim * 0.55 + Math.max(lexicalDescSim, nameOverlap) * 0.45
        : lexicalDescSim * 0.5 + nameOverlap * 0.5
    )
  );

  // 3. Image similarity
  let imageSimilarity = 0;
  if (
    lost.image_embedding &&
    found.image_embedding &&
    lost.image_embedding.length === found.image_embedding.length
  ) {
    const rawCos = cosineSimilarity(lost.image_embedding, found.image_embedding) * 100;
    // Blend visual histogram cosine with color/item alignment so same-background photos of unrelated items don't inflate
    const colorGate = computeColorSimilarity(lost.color, found.color);
    imageSimilarity = Math.round(
      lost.image_embedding.length <= 64
        ? rawCos * 0.55 + Math.max(colorGate, nameOverlap) * 0.45
        : rawCos
    );
  } else if (lost.image_analysis_summary && found.image_analysis_summary) {
    const colorCheck = computeColorSimilarity(
      lost.image_analysis_summary.primary_color || lost.color,
      found.image_analysis_summary.primary_color || found.color
    );
    const typeCheck =
      jaccardSimilarity(
        tokenize(lost.image_analysis_summary.detected_item_type || lost.item_name),
        tokenize(found.image_analysis_summary.detected_item_type || found.item_name)
      ) * 100;
    imageSimilarity = Math.round(colorCheck * 0.45 + typeCheck * 0.55);
  } else {
    // Cross-modal fallback: compare visual analysis attributes against report text attributes
    const visualColor =
      found.image_analysis_summary?.primary_color || lost.image_analysis_summary?.primary_color;
    const colorAlign = visualColor
      ? computeColorSimilarity(lost.color, found.color)
      : computeColorSimilarity(lost.color, found.color) * 0.6;
    imageSimilarity = Math.round(colorAlign * 0.45 + nameOverlap * 0.55);
  }

  // 4. Color similarity
  const colorSimilarity = computeColorSimilarity(lost.color, found.color);

  // 5. Location proximity
  const locationProximity = computeLocationSimilarity(
    lost.location,
    lost.building_block,
    lost.latitude,
    lost.longitude,
    found.location,
    found.building_block,
    found.latitude,
    found.longitude
  );

  // 6. Date proximity
  const dateProximity = computeDateSimilarity(lost.report_date, found.report_date);

  // 7. Brand & distinctive feature alignment
  let brandScore = 20;
  if (lost.brand && found.brand) {
    brandScore = lost.brand.trim().toLowerCase() === found.brand.trim().toLowerCase() ? 100 : 0;
  }
  const privateOverlap =
    lost.private_details && found.private_details
      ? jaccardSimilarity(tokenize(lost.private_details), tokenize(found.private_details)) * 100
      : 20;
  const brandFeatureSimilarity = Math.round(brandScore * 0.6 + privateOverlap * 0.4);

  // Weighted sum normalized by sum of weights
  const totalWeight =
    weights.imageSimilarity +
    weights.descriptionSimilarity +
    weights.category +
    weights.color +
    weights.locationProximity +
    weights.dateProximity +
    weights.brandAndFeatures;

  const rawWeighted =
    (imageSimilarity * weights.imageSimilarity +
      descriptionSimilarity * weights.descriptionSimilarity +
      categorySimilarity * weights.category +
      colorSimilarity * weights.color +
      locationProximity * weights.locationProximity +
      dateProximity * weights.dateProximity +
      brandFeatureSimilarity * weights.brandAndFeatures) /
    Math.max(1, totalWeight);

  // Guard against false positives:
  // 1) Different category without strong non-color item-name match
  // 2) Same category but zero item-name overlap and mismatched color
  // 3) Explicitly conflicting known brands (e.g. Texas Instruments vs JBL)
  // 4) Same category + mismatched color when item-name overlap is partial (< 45%)
  const conflictingBrand =
    Boolean(lost.brand && found.brand && lost.brand.trim().toLowerCase() !== found.brand.trim().toLowerCase());
  const isUnrelated =
    (categorySimilarity === 0 && nameOverlap < 35) ||
    (nameOverlap === 0 && lexicalDescSim < 10 && colorSimilarity < 50) ||
    (colorSimilarity === 0 && nameOverlap < 45) ||
    conflictingBrand;
  const weighted = isUnrelated ? Math.min(rawWeighted, 34) : rawWeighted;

  const overallScore = Number(Math.min(100, Math.max(0, weighted)).toFixed(2));
  const confidenceTier = classifyMatchTier(overallScore, thresholds);

  const reasons: string[] = [];
  if (categorySimilarity >= 75) reasons.push(`Category match (${lost.category_name})`);
  if (colorSimilarity >= 80) reasons.push(`Color match (${lost.color} / ${found.color})`);
  if (imageSimilarity >= 70) reasons.push(`Visual similarity ${imageSimilarity}%`);
  if (descriptionSimilarity >= 65) reasons.push(`Description alignment ${descriptionSimilarity}%`);
  if (locationProximity >= 70) reasons.push(`Nearby location (${found.location})`);
  if (dateProximity >= 75) reasons.push(`Timeline consistent`);

  const explanation =
    reasons.length > 0
      ? `Ranked ${overallScore}% (${confidenceTier.replaceAll('_', ' ')}) based on: ${reasons.join('; ')}. Ownership is not confirmed until verification succeeds.`
      : `Low-to-moderate similarity (${overallScore}%). Requires verification before assuming ownership.`;

  return {
    overallScore,
    confidenceTier,
    explanation,
    factors: {
      imageSimilarity,
      descriptionSimilarity,
      categorySimilarity,
      colorSimilarity,
      locationProximity,
      dateProximity,
      brandFeatureSimilarity,
    },
  };
}

export interface UpsertedMatch {
  matchId: string;
  lostReportId: string;
  foundReportId: string;
  lostUserId: string;
  foundUserId: string;
  overallScore: number;
  confidenceTier: string;
  isNew: boolean;
}

async function upsertMatchRecord(
  lost: ReportRecord,
  found: ReportRecord,
  scored: ReturnType<typeof scoreLostAndFoundPair>,
  weights: MatchingWeights,
  source: 'ai_engine' | 'manual_admin' = 'ai_engine'
): Promise<UpsertedMatch> {
  const existing = await db.query<{ id: string }>(
    'SELECT id FROM potential_matches WHERE lost_report_id = $1 AND found_report_id = $2',
    [lost.id, found.id]
  );

  let matchId: string;
  let isNew = false;

  if (existing.rows.length > 0) {
    matchId = existing.rows[0].id;
    await db.query(
      `UPDATE potential_matches
       SET overall_score = $1, confidence_tier = $2, explanation = $3, updated_at = NOW()
       WHERE id = $4`,
      [scored.overallScore, scored.confidenceTier, scored.explanation, matchId]
    );
    await db.query(
      `UPDATE match_scores
       SET image_similarity = $1, description_similarity = $2, category_similarity = $3,
           color_similarity = $4, location_proximity = $5, date_proximity = $6,
           brand_feature_similarity = $7, weights_snapshot = $8::jsonb, updated_at = NOW()
       WHERE match_id = $9`,
      [
        scored.factors.imageSimilarity,
        scored.factors.descriptionSimilarity,
        scored.factors.categorySimilarity,
        scored.factors.colorSimilarity,
        scored.factors.locationProximity,
        scored.factors.dateProximity,
        scored.factors.brandFeatureSimilarity,
        JSON.stringify(weights),
        matchId,
      ]
    );
  } else {
    isNew = true;
    const inserted = await db.query<{ id: string }>(
      `INSERT INTO potential_matches (
        lost_report_id, found_report_id, overall_score, confidence_tier, status, match_source, explanation
      ) VALUES ($1, $2, $3, $4, 'POTENTIAL_MATCH', $5, $6)
      RETURNING id`,
      [lost.id, found.id, scored.overallScore, scored.confidenceTier, source, scored.explanation]
    );
    matchId = inserted.rows[0].id;

    await db.query(
      `INSERT INTO match_scores (
        match_id, image_similarity, description_similarity, category_similarity,
        color_similarity, location_proximity, date_proximity, brand_feature_similarity,
        weights_snapshot
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [
        matchId,
        scored.factors.imageSimilarity,
        scored.factors.descriptionSimilarity,
        scored.factors.categorySimilarity,
        scored.factors.colorSimilarity,
        scored.factors.locationProximity,
        scored.factors.dateProximity,
        scored.factors.brandFeatureSimilarity,
        JSON.stringify(weights),
      ]
    );

    // Move report status to POTENTIAL_MATCH if still in initial reported state
    await db.query(
      `UPDATE lost_reports SET status = 'POTENTIAL_MATCH', updated_at = NOW()
       WHERE id = $1 AND status = 'LOST_REPORTED'`,
      [lost.id]
    );
    await db.query(
      `UPDATE found_reports SET status = 'POTENTIAL_MATCH', updated_at = NOW()
       WHERE id = $1 AND status = 'FOUND_REPORTED'`,
      [found.id]
    );
  }

  return {
    matchId,
    lostReportId: lost.id,
    foundReportId: found.id,
    lostUserId: lost.user_id,
    foundUserId: found.user_id,
    overallScore: scored.overallScore,
    confidenceTier: scored.confidenceTier,
    isNew,
  };
}

export async function runMatchingForLostReport(lostReportId: string): Promise<UpsertedMatch[]> {
  const lost = await loadLostCandidate(lostReportId);
  if (!lost || lost.status === 'DRAFT' || lost.status === 'WITHDRAWN' || lost.status === 'CLOSED') {
    return [];
  }

  const { weights, thresholds } = await getMatchingConfig();

  const foundCandidatesRes = await db.query<{ id: string }>(
    `SELECT id FROM found_reports
     WHERE status NOT IN ('RECOVERED', 'CLOSED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')
       AND user_id <> $1`,
    [lost.user_id]
  );

  const results: UpsertedMatch[] = [];
  for (const row of foundCandidatesRes.rows) {
    const found = await loadFoundCandidate(row.id);
    if (!found) continue;
    const scored = scoreLostAndFoundPair(lost, found, weights, thresholds);
    if (scored.overallScore >= thresholds.minReportScore) {
      const match = await upsertMatchRecord(lost, found, scored, weights);
      results.push(match);
    }
  }

  return results.sort((a, b) => b.overallScore - a.overallScore);
}

export async function runMatchingForFoundReport(foundReportId: string): Promise<UpsertedMatch[]> {
  const found = await loadFoundCandidate(foundReportId);
  if (!found || found.status === 'REJECTED' || found.status === 'WITHDRAWN' || found.status === 'CLOSED') {
    return [];
  }

  const { weights, thresholds } = await getMatchingConfig();

  const lostCandidatesRes = await db.query<{ id: string }>(
    `SELECT id FROM lost_reports
     WHERE is_draft = FALSE
       AND status NOT IN ('DRAFT', 'RECOVERED', 'CLOSED', 'REJECTED', 'WITHDRAWN', 'EXPIRED')
       AND user_id <> $1`,
    [found.user_id]
  );

  const results: UpsertedMatch[] = [];
  for (const row of lostCandidatesRes.rows) {
    const lost = await loadLostCandidate(row.id);
    if (!lost) continue;
    const scored = scoreLostAndFoundPair(lost, found, weights, thresholds);
    if (scored.overallScore >= thresholds.minReportScore) {
      const match = await upsertMatchRecord(lost, found, scored, weights);
      results.push(match);
    }
  }

  return results.sort((a, b) => b.overallScore - a.overallScore);
}

export async function createManualAdminMatch(
  lostReportId: string,
  foundReportId: string,
  adminUserId: string,
  notes?: string
): Promise<UpsertedMatch> {
  const lost = await loadLostCandidate(lostReportId);
  const found = await loadFoundCandidate(foundReportId);
  if (!lost || !found) {
    throw new Error('Lost or Found report not found for manual match.');
  }
  const { weights, thresholds } = await getMatchingConfig();
  const scored = scoreLostAndFoundPair(lost, found, weights, thresholds);
  const match = await upsertMatchRecord(lost, found, scored, weights, 'manual_admin');

  await db.query(
    `UPDATE potential_matches
     SET reviewed_by = $1, review_notes = $2, reviewed_at = NOW(), updated_at = NOW()
     WHERE id = $3`,
    [adminUserId, notes || 'Manually linked by administrator', match.matchId]
  );

  return match;
}
