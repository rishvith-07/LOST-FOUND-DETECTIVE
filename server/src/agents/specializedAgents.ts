import { z } from 'zod';
import { executeWithAIFallback } from '../ai/providerManager.js';
import { db } from '../db/database.js';
import {
  runMatchingForFoundReport,
  runMatchingForLostReport,
} from '../services/matchingEngine.js';
import { createNotification, type NotificationType } from '../services/notificationService.js';
import { extractVisualMetadata } from '../services/storageService.js';
import { redactSensitivePatterns } from '../utils/sanitize.js';
import { BaseAgent, type AgentContext } from './baseAgent.js';

// -----------------------------------------------------------------------------
// Agent 1: Image Analysis Agent
// -----------------------------------------------------------------------------
const imageInputSchema = z.object({
  imageId: z.string().uuid(),
  reportType: z.enum(['lost', 'found']),
  reportId: z.string().uuid(),
  mimeType: z.string(),
  imageBuffer: z.instanceof(Buffer),
});

const imageOutputSchema = z.object({
  imageId: z.string().uuid(),
  detectedCategory: z.string(),
  detectedItemType: z.string(),
  primaryColor: z.string(),
  visibleBrand: z.string(),
  confidenceScore: z.number(),
  aiProcessed: z.boolean(),
  fallbackUsed: z.boolean(),
});

export class ImageAnalysisAgent extends BaseAgent<z.infer<typeof imageInputSchema>, z.infer<typeof imageOutputSchema>> {
  readonly agentName = 'ImageAnalysisAgent';
  readonly permissions = ['image:read', 'image_analysis:write', 'item_embeddings:write'];
  readonly inputSchema = imageInputSchema;
  readonly outputSchema = imageOutputSchema;

  protected async executeCore(input: z.infer<typeof imageInputSchema>, _context: AgentContext) {
    const visual = await extractVisualMetadata(input.imageBuffer);
    const { result, providerUsed, fallbackUsed } = await executeWithAIFallback((provider) =>
      provider.analyzeImage({
        imageBuffer: input.imageBuffer,
        mimeType: input.mimeType,
        dominantColorName: visual.dominantColorName,
        dominantColorHex: visual.dominantColorHex,
        colorHistogram: visual.colorHistogram,
        width: visual.width,
        height: visual.height,
      })
    );

    await db.query(
      `INSERT INTO image_analysis (
        image_id, provider, model_name, ai_processed, fallback_used,
        detected_category, detected_item_type, primary_color, secondary_colors,
        visible_brand, distinctive_visual_features, structured_description,
        confidence_score, uncertainty_notes, raw_metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12, $13, $14, $15::jsonb)
      ON CONFLICT (image_id) DO UPDATE SET
        provider = EXCLUDED.provider,
        model_name = EXCLUDED.model_name,
        ai_processed = EXCLUDED.ai_processed,
        fallback_used = EXCLUDED.fallback_used,
        detected_category = EXCLUDED.detected_category,
        detected_item_type = EXCLUDED.detected_item_type,
        primary_color = EXCLUDED.primary_color,
        secondary_colors = EXCLUDED.secondary_colors,
        visible_brand = EXCLUDED.visible_brand,
        distinctive_visual_features = EXCLUDED.distinctive_visual_features,
        structured_description = EXCLUDED.structured_description,
        confidence_score = EXCLUDED.confidence_score,
        uncertainty_notes = EXCLUDED.uncertainty_notes,
        updated_at = NOW()`,
      [
        input.imageId,
        result.provider,
        result.modelName,
        result.aiProcessed,
        result.fallbackUsed,
        result.detectedCategory,
        result.detectedItemType,
        result.primaryColor,
        JSON.stringify(result.secondaryColors),
        result.visibleBrand,
        JSON.stringify(result.distinctiveVisualFeatures),
        result.structuredDescription,
        result.confidenceScore,
        result.uncertaintyNotes,
        JSON.stringify({ dominantColorHex: visual.dominantColorHex, width: visual.width, height: visual.height }),
      ]
    );

    await db.query(
      `INSERT INTO item_embeddings (
        report_type, lost_report_id, found_report_id, embedding_type,
        provider, model_name, dimensions, vector_data, ai_processed
      ) VALUES ($1, $2, $3, 'image', $4, $5, $6, $7::jsonb, $8)`,
      [
        input.reportType,
        input.reportType === 'lost' ? input.reportId : null,
        input.reportType === 'found' ? input.reportId : null,
        result.provider,
        result.modelName,
        result.visualEmbedding.length,
        JSON.stringify(result.visualEmbedding),
        result.aiProcessed,
      ]
    );

    return {
      output: {
        imageId: input.imageId,
        detectedCategory: result.detectedCategory,
        detectedItemType: result.detectedItemType,
        primaryColor: result.primaryColor,
        visibleBrand: result.visibleBrand,
        confidenceScore: result.confidenceScore,
        aiProcessed: result.aiProcessed,
        fallbackUsed: result.fallbackUsed,
      },
      providerUsed,
      fallbackUsed,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 2: Lost Item Analysis Agent
// -----------------------------------------------------------------------------
const reportAnalysisInputSchema = z.object({
  reportId: z.string().uuid(),
});
const reportAnalysisOutputSchema = z.object({
  reportId: z.string().uuid(),
  normalizedSummary: z.string(),
  keywords: z.array(z.string()),
  embeddingDimensions: z.number(),
});

export class LostItemAnalysisAgent extends BaseAgent<
  z.infer<typeof reportAnalysisInputSchema>,
  z.infer<typeof reportAnalysisOutputSchema>
> {
  readonly agentName = 'LostItemAnalysisAgent';
  readonly permissions = ['lost_reports:read_write', 'item_embeddings:write'];
  readonly inputSchema = reportAnalysisInputSchema;
  readonly outputSchema = reportAnalysisOutputSchema;

  protected async executeCore(input: z.infer<typeof reportAnalysisInputSchema>) {
    const res = await db.query<{
      id: string;
      item_name: string;
      description: string;
      brand: string | null;
      color: string;
      last_known_location: string;
      category_name: string;
    }>(
      `SELECT lr.id, lr.item_name, lr.description, lr.brand, lr.color, lr.last_known_location, c.name AS category_name
       FROM lost_reports lr JOIN categories c ON c.id = lr.category_id
       WHERE lr.id = $1`,
      [input.reportId]
    );
    const report = res.rows[0];
    if (!report) throw new Error('Lost report not found.');

    const normExec = await executeWithAIFallback((provider) =>
      provider.normalizeReport({
        reportType: 'lost',
        itemName: report.item_name,
        categoryName: report.category_name,
        description: report.description,
        brand: report.brand,
        color: report.color,
        location: report.last_known_location,
      })
    );

    const textToEmbed = `${report.item_name} ${report.category_name} ${report.color} ${report.brand || ''} ${redactSensitivePatterns(report.description)}`;
    const embExec = await executeWithAIFallback((provider) => provider.generateTextEmbedding(textToEmbed));

    await db.query(
      `UPDATE lost_reports
       SET ai_normalized_summary = $1,
           ai_extracted_attributes = $2::jsonb,
           updated_at = NOW()
       WHERE id = $3`,
      [
        normExec.result.normalizedSummary,
        JSON.stringify({
          keywords: normExec.result.extractedKeywords,
          inferredItemType: normExec.result.inferredItemType,
          aiProcessed: normExec.result.aiProcessed,
        }),
        report.id,
      ]
    );

    await db.query("DELETE FROM item_embeddings WHERE lost_report_id = $1 AND embedding_type = 'text'", [report.id]);
    await db.query(
      `INSERT INTO item_embeddings (
        report_type, lost_report_id, found_report_id, embedding_type,
        provider, model_name, dimensions, vector_data, ai_processed
      ) VALUES ('lost', $1, NULL, 'text', $2, $3, $4, $5::jsonb, $6)`,
      [
        report.id,
        embExec.result.provider,
        embExec.result.modelName,
        embExec.result.dimensions,
        JSON.stringify(embExec.result.vector),
        embExec.result.aiProcessed,
      ]
    );

    return {
      output: {
        reportId: report.id,
        normalizedSummary: normExec.result.normalizedSummary,
        keywords: normExec.result.extractedKeywords,
        embeddingDimensions: embExec.result.dimensions,
      },
      providerUsed: normExec.providerUsed,
      fallbackUsed: normExec.fallbackUsed || embExec.fallbackUsed,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 3: Found Item Analysis Agent
// -----------------------------------------------------------------------------
export class FoundItemAnalysisAgent extends BaseAgent<
  z.infer<typeof reportAnalysisInputSchema>,
  z.infer<typeof reportAnalysisOutputSchema>
> {
  readonly agentName = 'FoundItemAnalysisAgent';
  readonly permissions = ['found_reports:read_write', 'item_embeddings:write'];
  readonly inputSchema = reportAnalysisInputSchema;
  readonly outputSchema = reportAnalysisOutputSchema;

  protected async executeCore(input: z.infer<typeof reportAnalysisInputSchema>) {
    const res = await db.query<{
      id: string;
      item_name: string;
      description: string;
      brand: string | null;
      color: string;
      found_location: string;
      category_name: string;
    }>(
      `SELECT fr.id, fr.item_name, fr.description, fr.brand, fr.color, fr.found_location, c.name AS category_name
       FROM found_reports fr JOIN categories c ON c.id = fr.category_id
       WHERE fr.id = $1`,
      [input.reportId]
    );
    const report = res.rows[0];
    if (!report) throw new Error('Found report not found.');

    const normExec = await executeWithAIFallback((provider) =>
      provider.normalizeReport({
        reportType: 'found',
        itemName: report.item_name,
        categoryName: report.category_name,
        description: report.description,
        brand: report.brand,
        color: report.color,
        location: report.found_location,
      })
    );

    // Note: additional_observations is intentionally excluded from public summary & text embedding
    const textToEmbed = `${report.item_name} ${report.category_name} ${report.color} ${report.brand || ''} ${redactSensitivePatterns(report.description)}`;
    const embExec = await executeWithAIFallback((provider) => provider.generateTextEmbedding(textToEmbed));

    await db.query(
      `UPDATE found_reports
       SET ai_normalized_summary = $1,
           ai_extracted_attributes = $2::jsonb,
           updated_at = NOW()
       WHERE id = $3`,
      [
        normExec.result.normalizedSummary,
        JSON.stringify({
          keywords: normExec.result.extractedKeywords,
          inferredItemType: normExec.result.inferredItemType,
          aiProcessed: normExec.result.aiProcessed,
        }),
        report.id,
      ]
    );

    await db.query("DELETE FROM item_embeddings WHERE found_report_id = $1 AND embedding_type = 'text'", [report.id]);
    await db.query(
      `INSERT INTO item_embeddings (
        report_type, lost_report_id, found_report_id, embedding_type,
        provider, model_name, dimensions, vector_data, ai_processed
      ) VALUES ('found', NULL, $1, 'text', $2, $3, $4, $5::jsonb, $6)`,
      [
        report.id,
        embExec.result.provider,
        embExec.result.modelName,
        embExec.result.dimensions,
        JSON.stringify(embExec.result.vector),
        embExec.result.aiProcessed,
      ]
    );

    return {
      output: {
        reportId: report.id,
        normalizedSummary: normExec.result.normalizedSummary,
        keywords: normExec.result.extractedKeywords,
        embeddingDimensions: embExec.result.dimensions,
      },
      providerUsed: normExec.providerUsed,
      fallbackUsed: normExec.fallbackUsed || embExec.fallbackUsed,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 4: Matching Agent
// -----------------------------------------------------------------------------
const matchingInputSchema = z.object({
  reportType: z.enum(['lost', 'found']),
  reportId: z.string().uuid(),
});
const matchingOutputSchema = z.object({
  matchesCount: z.number(),
  newMatchesCount: z.number(),
  topScore: z.number().nullable(),
  matches: z.array(
    z.object({
      matchId: z.string().uuid(),
      lostReportId: z.string().uuid(),
      foundReportId: z.string().uuid(),
      lostUserId: z.string().uuid(),
      foundUserId: z.string().uuid(),
      overallScore: z.number(),
      confidenceTier: z.string(),
      isNew: z.boolean(),
    })
  ),
});

export class MatchingAgent extends BaseAgent<z.infer<typeof matchingInputSchema>, z.infer<typeof matchingOutputSchema>> {
  readonly agentName = 'MatchingAgent';
  readonly permissions = ['reports:read', 'potential_matches:write', 'match_scores:write'];
  readonly inputSchema = matchingInputSchema;
  readonly outputSchema = matchingOutputSchema;

  protected async executeCore(input: z.infer<typeof matchingInputSchema>) {
    const matches =
      input.reportType === 'lost'
        ? await runMatchingForLostReport(input.reportId)
        : await runMatchingForFoundReport(input.reportId);

    return {
      output: {
        matchesCount: matches.length,
        newMatchesCount: matches.filter((m) => m.isNew).length,
        topScore: matches[0]?.overallScore ?? null,
        matches,
      },
      providerUsed: 'weighted-matching-engine',
      fallbackUsed: false,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 5: Ownership Verification Agent
// -----------------------------------------------------------------------------
const verifyStartInputSchema = z.object({
  matchId: z.string().uuid(),
});
const verifyStartOutputSchema = z.object({
  matchId: z.string().uuid(),
  questionsCreated: z.number(),
  questionIds: z.array(z.string().uuid()),
});

export class OwnershipVerificationQuestionAgent extends BaseAgent<
  z.infer<typeof verifyStartInputSchema>,
  z.infer<typeof verifyStartOutputSchema>
> {
  readonly agentName = 'OwnershipVerificationAgent';
  readonly permissions = ['verification_questions:write', 'hidden_attributes:read_internal_only'];
  readonly inputSchema = verifyStartInputSchema;
  readonly outputSchema = verifyStartOutputSchema;

  protected async executeCore(input: z.infer<typeof verifyStartInputSchema>) {
    // Check if questions already exist
    const existing = await db.query<{ id: string }>(
      'SELECT id FROM verification_questions WHERE match_id = $1 ORDER BY question_order ASC',
      [input.matchId]
    );
    if (existing.rows.length > 0) {
      return {
        output: {
          matchId: input.matchId,
          questionsCreated: existing.rows.length,
          questionIds: existing.rows.map((r) => r.id),
        },
        providerUsed: 'cached',
        fallbackUsed: false,
      };
    }

    const matchRes = await db.query<{
      item_name: string;
      category_name: string;
      found_description: string;
      found_brand: string | null;
      found_color: string;
      additional_observations: string | null;
      distinctive_features: string | null;
    }>(
      `SELECT fr.item_name, c.name AS category_name, fr.description AS found_description,
              fr.brand AS found_brand, fr.color AS found_color,
              fr.additional_observations, lr.distinctive_features
       FROM potential_matches pm
       JOIN found_reports fr ON fr.id = pm.found_report_id
       JOIN lost_reports lr ON lr.id = pm.lost_report_id
       JOIN categories c ON c.id = fr.category_id
       WHERE pm.id = $1`,
      [input.matchId]
    );

    const ctx = matchRes.rows[0];
    if (!ctx) throw new Error('Match record not found for verification.');

    const { result, providerUsed, fallbackUsed } = await executeWithAIFallback((provider) =>
      provider.generateVerificationQuestions({
        itemName: ctx.item_name,
        categoryName: ctx.category_name,
        foundDescription: ctx.found_description,
        foundBrand: ctx.found_brand,
        foundColor: ctx.found_color,
        hiddenObservations: ctx.additional_observations,
        lostDistinctiveFeatures: ctx.distinctive_features,
      })
    );

    const questionIds: string[] = [];
    for (const q of result.questions) {
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO verification_questions (
          match_id, question_order, question_text, question_category,
          expected_answer_keywords, expected_answer_summary, generated_by_provider
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
        RETURNING id`,
        [
          input.matchId,
          q.questionOrder,
          q.questionText,
          q.questionCategory,
          JSON.stringify(q.expectedAnswerKeywords),
          q.expectedAnswerSummary,
          result.provider,
        ]
      );
      questionIds.push(inserted.rows[0].id);
    }

    return {
      output: {
        matchId: input.matchId,
        questionsCreated: questionIds.length,
        questionIds,
      },
      providerUsed,
      fallbackUsed,
    };
  }
}

const verifyEvalInputSchema = z.object({
  matchId: z.string().uuid(),
  claimantUserId: z.string().uuid(),
  attemptNumber: z.number().int().min(1),
  answers: z.array(
    z.object({
      questionId: z.string().uuid(),
      answerText: z.string().min(1),
    })
  ),
});

const verifyEvalOutputSchema = z.object({
  matchId: z.string().uuid(),
  averageScore: z.number(),
  allConsistent: z.boolean(),
  requiresAdminReview: z.boolean(),
  recommendedStatus: z.enum(['VERIFICATION_APPROVED', 'ADMIN_REVIEW_REQUIRED', 'REJECTED']),
  summaryNotes: z.string(),
});

export class OwnershipVerificationEvalAgent extends BaseAgent<
  z.infer<typeof verifyEvalInputSchema>,
  z.infer<typeof verifyEvalOutputSchema>
> {
  readonly agentName = 'OwnershipVerificationAgent';
  readonly permissions = ['verification_answers:write', 'verification:evaluate'];
  readonly inputSchema = verifyEvalInputSchema;
  readonly outputSchema = verifyEvalOutputSchema;

  protected async executeCore(input: z.infer<typeof verifyEvalInputSchema>) {
    const questionsRes = await db.query<{
      id: string;
      question_text: string;
      expected_answer_keywords: string[];
      expected_answer_summary: string;
    }>('SELECT id, question_text, expected_answer_keywords, expected_answer_summary FROM verification_questions WHERE match_id = $1', [
      input.matchId,
    ]);

    const qMap = new Map(questionsRes.rows.map((q) => [q.id, q]));
    let totalScore = 0;
    let count = 0;
    let anyInconsistent = false;
    let anyNeedsReview = false;
    let lastProvider = 'heuristic-fallback';
    let anyFallback = false;

    for (const ans of input.answers) {
      const q = qMap.get(ans.questionId);
      if (!q) continue;

      const evalExec = await executeWithAIFallback((provider) =>
        provider.evaluateVerificationAnswer({
          questionText: q.question_text,
          expectedKeywords: q.expected_answer_keywords,
          expectedSummary: q.expected_answer_summary,
          claimantAnswer: ans.answerText,
        })
      );

      lastProvider = evalExec.providerUsed;
      if (evalExec.fallbackUsed) anyFallback = true;

      if (!evalExec.result.isConsistent) anyInconsistent = true;
      if (evalExec.result.requiresAdminReview) anyNeedsReview = true;
      totalScore += evalExec.result.score;
      count += 1;

      await db.query(
        `INSERT INTO verification_answers (
          match_id, question_id, claimant_user_id, attempt_number,
          answer_text, evaluation_score, is_consistent, evaluation_notes, requires_admin_review
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          input.matchId,
          ans.questionId,
          input.claimantUserId,
          input.attemptNumber,
          ans.answerText,
          evalExec.result.score,
          evalExec.result.isConsistent,
          evalExec.result.notes,
          evalExec.result.requiresAdminReview,
        ]
      );
    }

    const averageScore = count > 0 ? Math.round(totalScore / count) : 0;
    const allConsistent = !anyInconsistent && averageScore >= 55;
    // Controlled safety: never auto-approve purely on weak LLM score; escalate uncertain or mid-band cases to human admin
    const requiresAdminReview = anyNeedsReview || !allConsistent || averageScore < 80;

    let recommendedStatus: 'VERIFICATION_APPROVED' | 'ADMIN_REVIEW_REQUIRED' | 'REJECTED' =
      'ADMIN_REVIEW_REQUIRED';
    if (allConsistent && averageScore >= 80 && !requiresAdminReview) {
      recommendedStatus = 'VERIFICATION_APPROVED';
    } else if (!allConsistent && input.attemptNumber >= 3) {
      recommendedStatus = 'ADMIN_REVIEW_REQUIRED';
    }

    const summaryNotes =
      recommendedStatus === 'VERIFICATION_APPROVED'
        ? `Strong verification match (${averageScore}%). Consistent across all hidden attributes.`
        : `Verification scored ${averageScore}% and requires administrator review before releasing item custody.`;

    return {
      output: {
        matchId: input.matchId,
        averageScore,
        allConsistent,
        requiresAdminReview,
        recommendedStatus,
        summaryNotes,
      },
      providerUsed: lastProvider,
      fallbackUsed: anyFallback,
      requiresApproval: requiresAdminReview,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 6: Notification Agent
// -----------------------------------------------------------------------------
const notifyInputSchema = z.object({
  notifications: z.array(
    z.object({
      userId: z.string().uuid(),
      type: z.string(),
      title: z.string(),
      message: z.string(),
      relatedEntityType: z.string().optional(),
      relatedEntityId: z.string().uuid().optional(),
      dedupeKey: z.string().optional(),
    })
  ),
});
const notifyOutputSchema = z.object({
  sentCount: z.number(),
  skippedDuplicates: z.number(),
});

export class NotificationAgent extends BaseAgent<z.infer<typeof notifyInputSchema>, z.infer<typeof notifyOutputSchema>> {
  readonly agentName = 'NotificationAgent';
  readonly permissions = ['notifications:write', 'email:send'];
  readonly inputSchema = notifyInputSchema;
  readonly outputSchema = notifyOutputSchema;

  protected async executeCore(input: z.infer<typeof notifyInputSchema>) {
    let sentCount = 0;
    let skippedDuplicates = 0;

    for (const item of input.notifications) {
      const res = await createNotification({
        userId: item.userId,
        type: item.type as NotificationType,
        title: item.title,
        message: item.message,
        relatedEntityType: item.relatedEntityType,
        relatedEntityId: item.relatedEntityId,
        dedupeKey: item.dedupeKey,
      });
      if (res.created) sentCount += 1;
      else skippedDuplicates += 1;
    }

    return {
      output: { sentCount, skippedDuplicates },
      providerUsed: 'notification-dispatcher',
      fallbackUsed: false,
    };
  }
}

// -----------------------------------------------------------------------------
// Agent 7: Recovery Coordination Agent
// -----------------------------------------------------------------------------
const recoveryCoordInputSchema = z.object({
  matchId: z.string().uuid(),
  claimantUserId: z.string().uuid(),
  finderUserId: z.string().uuid(),
  targetStatus: z.string(),
  notes: z.string().optional(),
});
const recoveryCoordOutputSchema = z.object({
  recoveryRequestId: z.string().uuid(),
  status: z.string(),
});

export class RecoveryCoordinationAgent extends BaseAgent<
  z.infer<typeof recoveryCoordInputSchema>,
  z.infer<typeof recoveryCoordOutputSchema>
> {
  readonly agentName = 'RecoveryCoordinationAgent';
  readonly permissions = ['recovery_requests:write', 'recovery_history:write'];
  readonly inputSchema = recoveryCoordInputSchema;
  readonly outputSchema = recoveryCoordOutputSchema;

  protected async executeCore(input: z.infer<typeof recoveryCoordInputSchema>) {
    const existing = await db.query<{ id: string; status: string }>(
      'SELECT id, status FROM recovery_requests WHERE match_id = $1',
      [input.matchId]
    );

    let recoveryId: string;
    let prevStatus: string | null = null;

    if (existing.rows.length > 0) {
      recoveryId = existing.rows[0].id;
      prevStatus = existing.rows[0].status;
      await db.query(
        'UPDATE recovery_requests SET status = $1, updated_at = NOW() WHERE id = $2',
        [input.targetStatus, recoveryId]
      );
    } else {
      const created = await db.query<{ id: string }>(
        `INSERT INTO recovery_requests (match_id, claimant_user_id, finder_user_id, status)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [input.matchId, input.claimantUserId, input.finderUserId, input.targetStatus]
      );
      recoveryId = created.rows[0].id;
    }

    await db.query(
      `INSERT INTO recovery_history (recovery_request_id, previous_status, new_status, actor_type, notes)
       VALUES ($1, $2, $3, 'agent', $4)`,
      [recoveryId, prevStatus, input.targetStatus, input.notes || 'Coordinated by RecoveryCoordinationAgent']
    );

    return {
      output: { recoveryRequestId: recoveryId, status: input.targetStatus },
      providerUsed: 'recovery-state-machine',
      fallbackUsed: false,
    };
  }
}
