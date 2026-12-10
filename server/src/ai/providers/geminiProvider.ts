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

export class GeminiAIProvider implements AIProvider {
  readonly name = 'gemini';

  isAvailable(): boolean {
    return Boolean(env.geminiApiKey);
  }

  private async generateJson<T>(model: string, parts: unknown[]): Promise<T> {
    if (!env.geminiApiKey) throw new Error('GEMINI_API_KEY is not configured.');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.geminiApiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${errText.slice(0, 300)}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini returned empty response.');
    }
    return JSON.parse(rawText) as T;
  }

  async analyzeImage(input: ImageAnalysisInput): Promise<ImageAnalysisOutput> {
    const prompt = `Analyze this lost/found item photograph for a campus Lost & Found system.
Return strict JSON with keys:
- detectedCategory (one of: Electronics, Mobile Phones, Laptops, Wallets, ID Cards, Books, Bags, Keys, Clothing, Watches, Jewelry, Accessories, Other)
- detectedItemType (short noun phrase e.g. "Over-ear wireless headphones")
- primaryColor (single color word)
- secondaryColors (array of strings)
- visibleBrand (brand name if clearly visible, otherwise "Unknown")
- distinctiveVisualFeatures (array of visible physical features only)
- structuredDescription (concise 1-2 sentence objective visual description)
- confidenceScore (number 0-100)
- uncertaintyNotes (explicit note about what cannot be determined from the image, and never claim to read hidden serials or prove ownership)`;

    const parsed = await this.generateJson<{
      detectedCategory?: string;
      detectedItemType?: string;
      primaryColor?: string;
      secondaryColors?: string[];
      visibleBrand?: string;
      distinctiveVisualFeatures?: string[];
      structuredDescription?: string;
      confidenceScore?: number;
      uncertaintyNotes?: string;
    }>(env.geminiVisionModel, [
      { text: prompt },
      {
        inlineData: {
          mimeType: input.mimeType,
          data: input.imageBuffer.toString('base64'),
        },
      },
    ]);

    const descriptionText = `${parsed.detectedItemType || ''} ${parsed.primaryColor || ''} ${parsed.visibleBrand || ''} ${parsed.structuredDescription || ''}`.trim();
    let visualEmbedding = input.colorHistogram;
    try {
      const emb = await this.generateTextEmbedding(descriptionText);
      visualEmbedding = emb.vector;
    } catch {
      // Keep pixel histogram if embedding call fails
    }

    return {
      provider: this.name,
      modelName: env.geminiVisionModel,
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
        'Visual attributes are AI estimates and do not verify hidden characteristics or legal ownership.',
      visualEmbedding,
    };
  }

  async normalizeReport(input: ReportNormalizationInput): Promise<ReportNormalizationOutput> {
    const safeDesc = redactSensitivePatterns(input.description);
    const prompt = `Normalize this ${input.reportType} item report into structured JSON:
Item Name: ${input.itemName}
Category: ${input.categoryName}
Brand: ${input.brand || 'Unknown'}
Color: ${input.color}
Location: ${input.location}
Description: ${safeDesc}

Return JSON with keys: normalizedSummary (string), extractedKeywords (string[]), inferredItemType (string), normalizedColor (string), normalizedBrand (string|null).`;

    const parsed = await this.generateJson<{
      normalizedSummary?: string;
      extractedKeywords?: string[];
      inferredItemType?: string;
      normalizedColor?: string;
      normalizedBrand?: string | null;
    }>(env.geminiReasoningModel, [{ text: prompt }]);

    return {
      provider: this.name,
      modelName: env.geminiReasoningModel,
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
    if (!env.geminiApiKey) throw new Error('GEMINI_API_KEY is not configured.');
    const safeText = redactSensitivePatterns(text);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.geminiEmbeddingModel}:embedContent?key=${env.geminiApiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: { parts: [{ text: safeText }] },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`Gemini embedding failed (${response.status})`);
    }
    const data = (await response.json()) as { embedding?: { values?: number[] } };
    const values = data.embedding?.values;
    if (!values || values.length === 0) {
      throw new Error('Gemini returned empty embedding.');
    }

    return {
      provider: this.name,
      modelName: env.geminiEmbeddingModel,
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
    const prompt = `Generate 2 to 3 ownership verification questions for a claimant trying to prove ownership of a found item.
CRITICAL RULES:
- Never leak or include the expected answer inside the question text.
- Focus on hidden observations or distinctive features not disclosed publicly.
Item: ${context.itemName} (${context.categoryName}), Color: ${context.foundColor}, Brand: ${context.foundBrand || 'Unknown'}
Found hidden observations: ${context.hiddenObservations || 'None'}
Lost report distinctive features: ${context.lostDistinctiveFeatures || 'None'}

Return JSON object with key "questions": array of { questionOrder, questionText, questionCategory ("distinctive_feature"|"hidden_observation"|"brand_model"|"accessory_context"), expectedAnswerKeywords (string[]), expectedAnswerSummary (string) }.`;

    const parsed = await this.generateJson<{ questions?: VerificationQuestionDraft[] }>(
      env.geminiReasoningModel,
      [{ text: prompt }]
    );

    return {
      questions: Array.isArray(parsed.questions) ? parsed.questions : [],
      provider: this.name,
      aiProcessed: true,
    };
  }

  async evaluateVerificationAnswer(input: VerificationEvaluationInput): Promise<VerificationEvaluationOutput> {
    const prompt = `Evaluate a claimant's ownership verification answer against hidden expected details.
Question: ${input.questionText}
Expected summary: ${input.expectedSummary}
Expected keywords: ${input.expectedKeywords.join(', ')}
Claimant answer: ${input.claimantAnswer}

Return JSON: { score (0-100), isConsistent (boolean), requiresAdminReview (boolean), notes (string) }.
Be conservative: flag any vagueness or contradiction with requiresAdminReview=true.`;

    const parsed = await this.generateJson<{
      score?: number;
      isConsistent?: boolean;
      requiresAdminReview?: boolean;
      notes?: string;
    }>(env.geminiReasoningModel, [{ text: prompt }]);

    return {
      score: Math.min(100, Math.max(0, Number(parsed.score ?? 0))),
      isConsistent: Boolean(parsed.isConsistent),
      requiresAdminReview: parsed.requiresAdminReview ?? true,
      notes: parsed.notes || 'Evaluated by Gemini reasoning model.',
      provider: this.name,
      aiProcessed: true,
    };
  }
}
