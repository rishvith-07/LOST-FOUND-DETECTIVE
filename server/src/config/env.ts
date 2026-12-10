import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  port: number;
  appUrl: string;
  apiUrl: string;
  corsOrigin: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresIn: string;
  databaseUrl: string | undefined;
  dbSsl: boolean;
  pgliteDataDir: string;
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
  supabaseServiceRoleKey: string | undefined;
  supabaseStorageBucket: string;
  uploadDir: string;
  aiProvider: 'auto' | 'gemini' | 'openai' | 'fallback';
  geminiApiKey: string | undefined;
  geminiVisionModel: string;
  geminiReasoningModel: string;
  geminiEmbeddingModel: string;
  openaiApiKey: string | undefined;
  openaiVisionModel: string;
  openaiReasoningModel: string;
  openaiEmbeddingModel: string;
  smtpHost: string | undefined;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string | undefined;
  smtpPass: string | undefined;
  emailFrom: string;
}

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET)) {
  throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production.');
}

export const env: AppConfig = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  apiUrl: process.env.API_URL || 'http://localhost:5000',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'dev-only-access-secret-change-in-production-32chars',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev-only-refresh-secret-change-in-production-32chars',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  databaseUrl: process.env.DATABASE_URL?.trim() || undefined,
  dbSsl: process.env.DB_SSL !== 'false',
  pgliteDataDir: process.env.PGLITE_DATA_DIR || path.resolve(__dirname, '../../data/pgdata'),
  supabaseUrl: process.env.SUPABASE_URL?.trim() || undefined,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY?.trim() || undefined,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined,
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'item-images',
  uploadDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),
  aiProvider: (process.env.AI_PROVIDER as AppConfig['aiProvider']) || 'auto',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || undefined,
  geminiVisionModel: process.env.GEMINI_VISION_MODEL || 'gemini-2.0-flash',
  geminiReasoningModel: process.env.GEMINI_REASONING_MODEL || 'gemini-2.0-flash',
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004',
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || undefined,
  openaiVisionModel: process.env.OPENAI_VISION_MODEL || 'gpt-4o-mini',
  openaiReasoningModel: process.env.OPENAI_REASONING_MODEL || 'gpt-4o-mini',
  openaiEmbeddingModel: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
  smtpHost: process.env.SMTP_HOST?.trim() || undefined,
  smtpPort: Number(process.env.SMTP_PORT || 587),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER?.trim() || undefined,
  smtpPass: process.env.SMTP_PASS?.trim() || undefined,
  emailFrom: process.env.EMAIL_FROM || 'noreply@lostfounddetective.edu',
};
