import { redactSensitivePatterns } from '../../utils/sanitize.js';
import type {
  AIProvider,
  EmbeddingOutput,
  ImageAnalysisInput,
  ImageAnalysisOutput,
  ReportNormalizationInput,
  ReportNormalizationOutput,
  VerificationEvaluationInput,
  VerificationEvaluationOutput,
  VerificationQuestionDraft,
} from '../types.js';

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'is', 'was', 'are', 'were', 'it', 'its', 'this', 'that', 'near', 'by', 'from',
  'my', 'has', 'have', 'had', 'inside', 'very', 'some', 'small', 'large',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

export function buildDeterministicTextVector(text: string, dimensions = 256): number[] {
  const vec = new Array<number>(dimensions).fill(0);
  const tokens = tokenize(text);
  for (const token of tokens) {
    let hash = 2166136261;
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const idx = Math.abs(hash) % dimensions;
    vec[idx] += 1;
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  if (norm === 0) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export class FallbackAIProvider implements AIProvider {
  readonly name = 'heuristic-fallback';

  isAvailable(): boolean {
    return true;
  }

  async analyzeImage(input: ImageAnalysisInput): Promise<ImageAnalysisOutput> {
    const dimText =
      input.width && input.height ? `${input.width}x${input.height}px` : 'unknown resolution';

    return {
      provider: this.name,
      modelName: 'sharp-pixel-color-histogram-v1',
      aiProcessed: false,
      fallbackUsed: true,
      detectedCategory: 'Unclassified (AI vision unavailable)',
      detectedItemType: 'Uploaded item photograph',
      primaryColor: input.dominantColorName,
      secondaryColors: [],
      visibleBrand: 'Unknown',
      distinctiveVisualFeatures: [
        `Dominant pixel color ${input.dominantColorName} (${input.dominantColorHex})`,
        `Image dimensions ${dimText}`,
      ],
      structuredDescription: `Heuristic pixel analysis (non-AI fallback): Dominant color appears ${input.dominantColorName} (${input.dominantColorHex}), ${dimText}. Configure GEMINI_API_KEY or OPENAI_API_KEY for multimodal object recognition.`,
      confidenceScore: 25,
      uncertaintyNotes:
        'AI vision provider is not configured or unavailable. This output reflects deterministic pixel color statistics only and does not claim object recognition or ownership proof.',
      visualEmbedding: input.colorHistogram,
    };
  }

  async normalizeReport(input: ReportNormalizationInput): Promise<ReportNormalizationOutput> {
    const safeDesc = redactSensitivePatterns(input.description);
    const tokens = Array.from(new Set([...tokenize(input.itemName), ...tokenize(safeDesc)])).slice(0, 15);
    return {
      provider: this.name,
      modelName: 'deterministic-tokenizer-v1',
      aiProcessed: false,
      fallbackUsed: true,
      normalizedSummary: `${input.color} ${input.brand ? input.brand + ' ' : ''}${input.itemName} (${input.categoryName}) reported near ${input.location}.`,
      extractedKeywords: tokens,
      inferredItemType: input.itemName,
      normalizedColor: input.color.trim(),
      normalizedBrand: input.brand?.trim() || null,
    };
  }

  async generateTextEmbedding(text: string): Promise<EmbeddingOutput> {
    const vector = buildDeterministicTextVector(redactSensitivePatterns(text), 256);
    return {
      provider: this.name,
      modelName: 'hashed-tfidf-256d-v1',
      aiProcessed: false,
      dimensions: vector.length,
      vector,
    };
  }

  async generateVerificationQuestions(context: {
    itemName: string;
    categoryName: string;
    foundDescription: string;
    foundBrand: string | null;
    foundColor: string;
    hiddenObservations: string | null;
    lostDistinctiveFeatures: string | null;
  }): Promise<{ questions: VerificationQuestionDraft[]; provider: string; aiProcessed: boolean }> {
    const questions: VerificationQuestionDraft[] = [];

    if (context.hiddenObservations && context.hiddenObservations.trim().length > 0) {
      const keywords = Array.from(new Set(tokenize(context.hiddenObservations))).slice(0, 8);
      questions.push({
        questionOrder: 1,
        questionText: `Describe any specific sticker, engraving, scratch, mark, or hidden contents associated with this ${context.categoryName.toLowerCase()} item.`,
        questionCategory: 'hidden_observation',
        expectedAnswerKeywords: keywords,
        expectedAnswerSummary: context.hiddenObservations.trim(),
      });
    }

    if (context.foundBrand && context.foundBrand.trim().length > 0 && context.foundBrand.toLowerCase() !== 'unknown') {
      questions.push({
        questionOrder: questions.length + 1,
        questionText: `What is the exact brand or manufacturer name of the ${context.itemName}?`,
        questionCategory: 'brand_model',
        expectedAnswerKeywords: tokenize(context.foundBrand),
        expectedAnswerSummary: context.foundBrand.trim(),
      });
    }

    if (context.lostDistinctiveFeatures && context.lostDistinctiveFeatures.trim().length > 0) {
      const keywords = Array.from(new Set(tokenize(context.lostDistinctiveFeatures))).slice(0, 8);
      questions.push({
        questionOrder: questions.length + 1,
        questionText: 'Can you mention any protective case, strap, cable, or distinctive personal accessory kept with the item?',
        questionCategory: 'distinctive_feature',
        expectedAnswerKeywords: keywords,
        expectedAnswerSummary: context.lostDistinctiveFeatures.trim(),
      });
    }

    if (questions.length === 0) {
      const descKeywords = Array.from(new Set(tokenize(`${context.foundColor} ${context.foundDescription}`))).slice(0, 6);
      questions.push({
        questionOrder: 1,
        questionText: `Please confirm the primary color and any distinguishing physical details of your ${context.itemName}.`,
        questionCategory: 'accessory_context',
        expectedAnswerKeywords: descKeywords,
        expectedAnswerSummary: `${context.foundColor} ${context.foundDescription}`,
      });
    }

    return {
      questions,
      provider: this.name,
      aiProcessed: false,
    };
  }

  async evaluateVerificationAnswer(input: VerificationEvaluationInput): Promise<VerificationEvaluationOutput> {
    const answerTokens = new Set(tokenize(input.claimantAnswer));
    const expected = input.expectedKeywords.map((k) => k.toLowerCase());

    if (answerTokens.size === 0) {
      return {
        score: 0,
        isConsistent: false,
        requiresAdminReview: true,
        notes: 'Claimant provided an empty or uninformative answer.',
        provider: this.name,
        aiProcessed: false,
      };
    }

    if (expected.length === 0) {
      return {
        score: 50,
        isConsistent: true,
        requiresAdminReview: true,
        notes: 'No automated keyword baseline available; escalated for administrator verification review.',
        provider: this.name,
        aiProcessed: false,
      };
    }

    let matchedCount = 0;
    for (const kw of expected) {
      if (answerTokens.has(kw)) {
        matchedCount += 1;
      } else {
        // Check partial substring match for longer words
        for (const ans of answerTokens) {
          if (kw.length >= 4 && ans.length >= 4 && (ans.includes(kw) || kw.includes(ans))) {
            matchedCount += 0.75;
            break;
          }
        }
      }
    }

    // Score normalized against reasonable recall (matching >= 35% of hidden keywords is strong)
    const ratio = Math.min(1, matchedCount / Math.max(1, Math.min(expected.length, 3)));
    const score = Math.round(ratio * 100);
    const isConsistent = score >= 55;
    const requiresAdminReview = score < 80;

    return {
      score,
      isConsistent,
      requiresAdminReview,
      notes: isConsistent
        ? `Deterministic fallback evaluation: answer matched key hidden attributes (${score}% overlap). ${requiresAdminReview ? 'Admin review recommended before handover.' : ''}`.trim()
        : `Inconsistent or insufficient detail compared against hidden item attributes (${score}% overlap). Requires administrator review.`,
      provider: this.name,
      aiProcessed: false,
    };
  }
}
