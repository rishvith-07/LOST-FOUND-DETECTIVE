export type UserRole = 'student' | 'finder' | 'admin' | 'super_admin';

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  fullName: string;
  phone: string | null;
  organization: string;
  department: string | null;
  bio: string | null;
  preferredContactMethod: 'in_app' | 'email' | 'phone';
  isEmailVerified: boolean;
  isSuspended: boolean;
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string;
}

export interface ImageAnalysisSummary {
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
}

export interface ItemImage {
  id: string;
  publicUrl: string;
  originalFilename: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  isPrimary: boolean;
  analysis: ImageAnalysisSummary | null;
}

export interface LostReport {
  id: string;
  reportCode: string;
  userId: string;
  reporterName?: string;
  categoryId: string;
  categoryName?: string;
  itemName: string;
  description: string;
  brand: string | null;
  color: string;
  distinctiveFeatures?: string | null;
  dateLost: string;
  timeLost: string | null;
  lastKnownLocation: string;
  buildingBlock: string | null;
  contactPreference: string;
  status: string;
  isDraft: boolean;
  isFlagged?: boolean;
  aiNormalizedSummary?: string | null;
  images: ItemImage[];
  createdAt: string;
  updatedAt: string;
}

export interface FoundReport {
  id: string;
  reportCode: string;
  userId?: string;
  categoryId: string;
  categoryName?: string;
  itemName: string;
  description: string;
  brand: string | null;
  color: string;
  dateFound: string;
  timeFound: string | null;
  foundLocation: string;
  buildingBlock: string | null;
  custodyLocation: string;
  additionalObservations?: string | null;
  isAnonymousToPublic: boolean;
  finderDisplayName?: string;
  status: string;
  isFlagged?: boolean;
  aiNormalizedSummary?: string | null;
  images: ItemImage[];
  createdAt: string;
  updatedAt: string;
}

export interface PotentialMatch {
  id: string;
  overallScore: number;
  confidenceTier: 'HIGH_POTENTIAL_MATCH' | 'POSSIBLE_MATCH' | 'WEAK_MATCH' | 'LOW_RELEVANCE';
  status: string;
  matchSource: 'ai_engine' | 'manual_admin';
  explanation: string;
  categoryName: string;
  viewerRoleInMatch: 'claimant' | 'finder' | 'admin';
  scores: {
    imageSimilarity: number;
    descriptionSimilarity: number;
    categorySimilarity: number;
    colorSimilarity: number;
    locationProximity: number;
    dateProximity: number;
    brandFeatureSimilarity: number;
    weights: Record<string, number>;
  };
  lostReport: {
    id: string;
    reportCode: string;
    itemName: string;
    color: string;
    brand: string | null;
    location: string;
    dateLost: string;
    description: string;
    distinctiveFeatures?: string | null;
    images: ItemImage[];
  };
  foundReport: {
    id: string;
    reportCode: string;
    itemName: string;
    color: string;
    brand: string | null;
    location: string;
    dateFound: string;
    description: string;
    additionalObservations?: string | null;
    custodyLocation?: string;
    images: ItemImage[];
  };
  createdAt: string;
}

export interface VerificationQuestion {
  id: string;
  questionOrder: number;
  questionText: string;
  questionCategory: string;
  expectedAnswerKeywords?: string[];
  expectedAnswerSummary?: string;
}

export interface RecoveryRequestItem {
  id: string;
  matchId: string;
  status: string;
  overallScore: number;
  confidenceTier: string;
  lostCode: string;
  lostItemName: string;
  foundCode: string;
  foundItemName: string;
  custodyLocation: string;
  claimantUserId: string;
  claimantName: string;
  finderUserId: string;
  finderDisplayName: string;
  handoverLocation: string | null;
  handoverScheduledAt: string | null;
  handoverNotes: string | null;
  claimantConfirmed: boolean;
  finderConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  isRead: boolean;
  deliveryChannel: string;
  deliveryStatus: string;
  createdAt: string;
}
