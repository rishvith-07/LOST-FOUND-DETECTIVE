import { z } from 'zod';

export const createLostReportSchema = z.object({
  categoryId: z.string().uuid('Valid category ID is required'),
  itemName: z.string().trim().min(2, 'Item name is required').max(200),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  brand: z.string().trim().max(100).optional().nullable(),
  color: z.string().trim().min(2, 'Color is required').max(80),
  distinctiveFeatures: z.string().trim().max(1000).optional().nullable(),
  dateLost: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date lost must be YYYY-MM-DD'),
  timeLost: z.string().trim().max(20).optional().nullable(),
  lastKnownLocation: z.string().trim().min(2, 'Last known location is required').max(255),
  buildingBlock: z.string().trim().max(150).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  contactPreference: z.enum(['in_app', 'email', 'phone']).default('in_app'),
  isDraft: z
    .union([z.boolean(), z.string().transform((v) => v === 'true')])
    .optional()
    .default(false),
});

export const updateLostReportSchema = createLostReportSchema.partial().extend({
  status: z.enum(['DRAFT', 'LOST_REPORTED', 'WITHDRAWN', 'CLOSED']).optional(),
});

export const createFoundReportSchema = z.object({
  categoryId: z.string().uuid('Valid category ID is required'),
  itemName: z.string().trim().min(2, 'Item name or estimated type is required').max(200),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  brand: z.string().trim().max(100).optional().nullable(),
  color: z.string().trim().min(2, 'Color is required').max(80),
  dateFound: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date found must be YYYY-MM-DD'),
  timeFound: z.string().trim().max(20).optional().nullable(),
  foundLocation: z.string().trim().min(2, 'Found location is required').max(255),
  buildingBlock: z.string().trim().max(150).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  custodyLocation: z.string().trim().min(2, 'Current custody location is required').max(255),
  additionalObservations: z.string().trim().max(1000).optional().nullable(),
  isAnonymousToPublic: z
    .union([z.boolean(), z.string().transform((v) => v === 'true')])
    .optional()
    .default(false),
});

export const updateFoundReportSchema = createFoundReportSchema.partial().extend({
  status: z.enum(['FOUND_REPORTED', 'WITHDRAWN', 'CLOSED']).optional(),
});

export const submitVerificationAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().uuid(),
        answerText: z.string().trim().min(1, 'Answer cannot be empty').max(1000),
      })
    )
    .min(1, 'At least one answer is required'),
});

export const createRecoverySchema = z.object({
  matchId: z.string().uuid(),
  handoverLocation: z.string().trim().min(2).max(255).optional(),
  handoverScheduledAt: z.string().optional(),
  handoverNotes: z.string().trim().max(1000).optional(),
});

export const updateRecoveryStatusSchema = z.object({
  status: z.enum([
    'VERIFICATION_PENDING',
    'VERIFICATION_IN_PROGRESS',
    'VERIFICATION_APPROVED',
    'HANDOVER_PENDING',
    'RECOVERED',
    'CLOSED',
    'REJECTED',
    'DISPUTED',
    'EXPIRED',
    'ADMIN_REVIEW_REQUIRED',
  ]),
  handoverLocation: z.string().trim().max(255).optional(),
  handoverScheduledAt: z.string().optional().nullable(),
  handoverNotes: z.string().trim().max(1000).optional(),
  notes: z.string().trim().max(500).optional(),
});
