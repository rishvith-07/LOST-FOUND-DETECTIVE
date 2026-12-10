export interface ImageAnalysisInput {
  imageBuffer: Buffer;
  mimeType: string;
  dominantColorName: string;
  dominantColorHex: string;
  colorHistogram: number[];
  width: number | null;
  height: number | null;
}

export interface ImageAnalysisOutput {
  provider: string;
  modelName: string;
  aiProcessed: boolean;
  fallbackUsed: boolean;
  detectedCategory: string;
  detectedItemType: string;
  primaryColor: string;
  secondaryColors: string[];
  visibleBrand: string;
  distinctiveVisualFeatures: string[];
  structuredDescription: string;
  confidenceScore: number;
  uncertaintyNotes: string;
  visualEmbedding: number[];
}

export interface ReportNormalizationInput {
  reportType: 'lost' | 'found';
  itemName: string;
  categoryName: string;
  description: string;
  brand?: string | null;
  color: string;
  location: string;
}

export interface ReportNormalizationOutput {
  provider: string;
  modelName: string;
  aiProcessed: boolean;
  fallbackUsed: boolean;
  normalizedSummary: string;
  extractedKeywords: string[];
  inferredItemType: string;
  normalizedColor: string;
  normalizedBrand: string | null;
}

export interface EmbeddingOutput {
  provider: string;
  modelName: string;
  aiProcessed: boolean;
  dimensions: number;
  vector: number[];
}

export interface VerificationQuestionDraft {
  questionOrder: number;
  questionText: string;
  questionCategory: 'distinctive_feature' | 'hidden_observation' | 'brand_model' | 'accessory_context';
  expectedAnswerKeywords: string[];
  expectedAnswerSummary: string;
}

export interface VerificationEvaluationInput {
  questionText: string;
  expectedKeywords: string[];
  expectedSummary: string;
  claimantAnswer: string;
}

export interface VerificationEvaluationOutput {
  score: number;
  isConsistent: boolean;
  requiresAdminReview: boolean;
  notes: string;
  provider: string;
  aiProcessed: boolean;
}

export interface AIProvider {
  readonly name: string;
  isAvailable(): boolean;
  analyzeImage(input: ImageAnalysisInput): Promise<ImageAnalysisOutput>;
  normalizeReport(input: ReportNormalizationInput): Promise<ReportNormalizationOutput>;
  generateTextEmbedding(text: string): Promise<EmbeddingOutput>;
  generateVerificationQuestions(context: {
    itemName: string;
    categoryName: string;
    foundDescription: string;
    foundBrand: string | null;
    foundColor: string;
    hiddenObservations: string | null;
    lostDistinctiveFeatures: string | null;
  }): Promise<{ questions: VerificationQuestionDraft[]; provider: string; aiProcessed: boolean }>;
  evaluateVerificationAnswer(input: VerificationEvaluationInput): Promise<VerificationEvaluationOutput>;
}
