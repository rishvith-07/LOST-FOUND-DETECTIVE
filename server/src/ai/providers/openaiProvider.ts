import { env } from '../../config/env.js';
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

export class OpenAIProvider implements AIProvider {
  readonly name = 'openai';

  isAvailable(): boolean {
    return Boolean(env.openaiApiKey);
  }

  private async chatJson<T>(model: string, messages: unknown[]): Promise<T> {
    if (!env.openaiApiKey) throw new Error('OPENAI_API_KEY is not configured.');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openaiApiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages,
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API error (${response.status}): ${errText.slice(0, 300)}`);
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('OpenAI returned empty completion.');
    }
    return JSON.parse(content) as T;
  }

  async analyzeImage(input: ImageAnalysisInput): Promise<ImageAnalysisOutput> {
    const dataUrl = `data:${input.mimeType};base64,${input.imageBuffer.toString('base64')}`;
    const parsed = await this.chatJson<{
      detectedCategory?: string;
      detectedItemType?: string;
      primaryColor?: string;
      secondaryColors?: string[];
      visibleBrand?: string;
      distinctiveVisualFeatures?: string[];
      structuredDescription?: string;
      confidenceScore?: number;
      uncertaintyNotes?: string;
    }>(env.openaiVisionModel, [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Analyze this lost/found item image. Return JSON with keys: detectedCategory, detectedItemType, primaryColor, secondaryColors (string[]), visibleBrand ("Unknown" if not clearly visible), distinctiveVisualFeatures (string[]), structuredDescription, confidenceScore (0-100), uncertaintyNotes (never claim to prove ownership or read hidden details).`,
          },
          { type: 'image_url', image_url: { url: dataUrl } },
        ],
      },
    ]);

    const descriptionText = `${parsed.detectedItemType || ''} ${parsed.primaryColor || ''} ${parsed.visibleBrand || ''} ${parsed.structuredDescription || ''}`.trim();
    let visualEmbedding = input.colorHistogram;
    try {
      const emb = await this.generateTextEmbedding(descriptionText);
      visualEmbedding = emb.vector;
    } catch {
      // Keep pixel histogram fallback
    }

    return {
      provider: this.name,
      modelName: env.openaiVisionModel,
      aiProcessed: true,
      fallbackUsed: false,
      detectedCategory: parsed.detectedCategory || 'Other',
      detectedItemType: parsed.detectedItemType || 'Item',
      primaryColor: parsed.primaryColor || input.dominantColorName,
      secondaryColors: Array.isArray(parsed.secondaryColors) ? parsed.secondaryColors : [],
      visibleBrand: parsed.visibleBrand || 'Unknown',
      distinctiveVisualFeatures: Array.isArray(parsed.distinctiveVisualFeatures)
        ? parsed.distinctiveVisualFeatures
        : [],
      structuredDescription: parsed.structuredDescription || 'Visual analysis completed.',
      confidenceScore: Math.min(100, Math.max(0, Number(parsed.confidenceScore ?? 75))),
      uncertaintyNotes:
        parsed.uncertaintyNotes ||
        'Visual attributes are AI estimates and do not prove ownership.',
      visualEmbedding,
    };
  }

  async normalizeReport(input: ReportNormalizationInput): Promise<ReportNormalizationOutput> {
    const safeDesc = redactSensitivePatterns(input.description);
    const parsed = await this.chatJson<{
      normalizedSummary?: string;
      extractedKeywords?: string[];
      inferredItemType?: string;
      normalizedColor?: string;
      normalizedBrand?: string | null;
    }>(env.openaiReasoningModel, [
      {
        role: 'user',
        content: `Normalize this ${input.reportType} item report to JSON (normalizedSummary, extractedKeywords, inferredItemType, normalizedColor, normalizedBrand):
Name: ${input.itemName}, Category: ${input.categoryName}, Brand: ${input.brand || 'Unknown'}, Color: ${input.color}, Location: ${input.location}, Description: ${safeDesc}`,
      },
    ]);

    return {
      provider: this.name,
      modelName: env.openaiReasoningModel,
      aiProcessed: true,
      fallbackUsed: false,
      normalizedSummary: parsed.normalizedSummary || safeDesc,
      extractedKeywords: Array.isArray(parsed.extractedKeywords) ? parsed.extractedKeywords : [],
      inferredItemType: parsed.inferredItemType || input.itemName,
      normalizedColor: parsed.normalizedColor || input.color,
      normalizedBrand: parsed.normalizedBrand ?? input.brand ?? null,
    };
  }

  async generateTextEmbedding(text: string): Promise<EmbeddingOutput> {
    if (!env.openaiApiKey) throw new Error('OPENAI_API_KEY is not configured.');
    const safeText = redactSensitivePatterns(text);

    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: env.openaiEmbeddingModel,
        input: safeText,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`OpenAI embedding failed (${response.status})`);
    }
    const data = (await response.json()) as { data?: Array<{ embedding?: number[] }> };
    const values = data.data?.[0]?.embedding;
    if (!values || values.length === 0) {
      throw new Error('OpenAI returned empty embedding.');
    }

    return {
      provider: this.name,
      modelName: env.openaiEmbeddingModel,
      aiProcessed: true,
      dimensions: values.length,
      vector: values,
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
    const parsed = await this.chatJson<{ questions?: VerificationQuestionDraft[] }>(
      env.openaiReasoningModel,
      [
        {
          role: 'user',
          content: `Generate 2-3 ownership verification questions WITHOUT revealing the expected answers in the questions.
Item: ${context.itemName} (${context.categoryName}), Color: ${context.foundColor}, Brand: ${context.foundBrand || 'Unknown'}
Hidden observations: ${context.hiddenObservations || 'None'}
Lost distinctive features: ${context.lostDistinctiveFeatures || 'None'}
Return JSON: { questions: [{ questionOrder, questionText, questionCategory, expectedAnswerKeywords, expectedAnswerSummary }] }`,
        },
      ]
    );

    return {
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      provider: this.name,
      aiProcessed: true,
    };
  }

  async evaluateVerificationAnswer(input: VerificationEvaluationInput): Promise<VerificationEvaluationOutput> {
    const parsed = await this.chatJson<{
      score?: number;
      isConsistent?: boolean;
      requiresAdminReview?: boolean;
      notes?: string;
    }>(env.openaiReasoningModel, [
      {
        role: 'user',
        content: `Evaluate claimant verification answer.
Question: ${input.questionText}
Expected summary: ${input.expectedSummary}
Expected keywords: ${input.expectedKeywords.join(', ')}
Claimant answer: ${input.claimantAnswer}
Return JSON: { score (0-100), isConsistent (boolean), requiresAdminReview (boolean), notes (string) }.`,
      },
    ]);

    return {
      score: Math.min(100, Math.max(0, Number(parsed.score ?? 0))),
      isConsistent: Boolean(parsed.isConsistent),
      requiresAdminReview: parsed.requiresAdminReview ?? true,
      notes: parsed.notes || 'Evaluated by OpenAI reasoning model.',
      provider: this.name,
      aiProcessed: true,
    };
  }
}
