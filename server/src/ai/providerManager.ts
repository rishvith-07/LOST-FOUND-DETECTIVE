import { env } from '../config/env.js';
import { db } from '../db/database.js';
import { FallbackAIProvider } from './providers/fallbackProvider.js';
import { GeminiAIProvider } from './providers/geminiProvider.js';
import { OpenAIProvider } from './providers/openaiProvider.js';
import type { AIProvider } from './types.js';

const geminiProvider = new GeminiAIProvider();
const openaiProvider = new OpenAIProvider();
const fallbackProvider = new FallbackAIProvider();

export async function getConfiguredProviderPreference(): Promise<'auto' | 'gemini' | 'openai' | 'fallback'> {
  try {
    const res = await db.query<{ setting_value: { preferredProvider?: string } }>(
      "SELECT setting_value FROM system_settings WHERE setting_key = 'ai_provider_config'"
    );
    const dbPref = res.rows[0]?.setting_value?.preferredProvider;
    if (dbPref === 'gemini' || dbPref === 'openai' || dbPref === 'fallback' || dbPref === 'auto') {
      return dbPref;
    }
  } catch {
    // Ignore DB lookup errors during early boot
  }
  return env.aiProvider;
}

export async function resolvePrimaryAIProvider(): Promise<AIProvider> {
  const pref = await getConfiguredProviderPreference();

  if (pref === 'fallback') return fallbackProvider;
  if (pref === 'gemini') return geminiProvider.isAvailable() ? geminiProvider : fallbackProvider;
  if (pref === 'openai') return openaiProvider.isAvailable() ? openaiProvider : fallbackProvider;

  // Auto mode: prefer Gemini, then OpenAI, then explicit fallback
  if (geminiProvider.isAvailable()) return geminiProvider;
  if (openaiProvider.isAvailable()) return openaiProvider;
  return fallbackProvider;
}

export async function executeWithAIFallback<T>(
  operation: (provider: AIProvider) => Promise<T>
): Promise<{ result: T; providerUsed: string; fallbackUsed: boolean; errorNote?: string }> {
  const primary = await resolvePrimaryAIProvider();
  if (primary.name === fallbackProvider.name) {
    const result = await operation(fallbackProvider);
    return { result, providerUsed: fallbackProvider.name, fallbackUsed: true };
  }

  try {
    const result = await operation(primary);
    return { result, providerUsed: primary.name, fallbackUsed: false };
  } catch (err) {
    const errorNote = err instanceof Error ? err.message : 'Primary AI provider failed';
    const result = await operation(fallbackProvider);
    return {
      result,
      providerUsed: fallbackProvider.name,
      fallbackUsed: true,
      errorNote,
    };
  }
}

export function getAIProviderStatus() {
  return {
    configuredDefault: env.aiProvider,
    providers: {
      gemini: { configured: geminiProvider.isAvailable(), visionModel: env.geminiVisionModel, embeddingModel: env.geminiEmbeddingModel },
      openai: { configured: openaiProvider.isAvailable(), visionModel: env.openaiVisionModel, embeddingModel: env.openaiEmbeddingModel },
      fallback: { configured: true, mode: 'deterministic-non-ai-fallback' },
    },
  };
}
