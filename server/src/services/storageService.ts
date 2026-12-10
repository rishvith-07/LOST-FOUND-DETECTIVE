import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface StoredImageResult {
  storageProvider: 'local' | 'supabase';
  storagePath: string;
  publicUrl: string;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  width: number | null;
  height: number | null;
  dominantColorHex: string;
  dominantColorName: string;
  colorHistogram: number[];
  normalizedBuffer: Buffer;
}

let supabaseAdminClient: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) return null;
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: { persistSession: false },
    });
  }
  return supabaseAdminClient;
}

function detectMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export function mapRgbToColorName(r: number, g: number, b: number): string {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const diff = max - min;

  if (diff < 22) {
    if (lightness < 55) return 'Black';
    if (lightness > 210) return 'White';
    if (lightness > 155) return 'Silver';
    return 'Gray';
  }

  let hue = 0;
  if (max === r) hue = ((g - b) / diff) % 6;
  else if (max === g) hue = (b - r) / diff + 2;
  else hue = (r - g) / diff + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;

  if (hue < 15 || hue >= 345) return lightness < 90 ? 'Brown' : 'Red';
  if (hue < 42) return lightness < 110 ? 'Brown' : 'Orange';
  if (hue < 70) return 'Yellow';
  if (hue < 165) return 'Green';
  if (hue < 255) return 'Blue';
  if (hue < 300) return 'Purple';
  return 'Pink';
}

export async function extractVisualMetadata(buffer: Buffer): Promise<{
  width: number | null;
  height: number | null;
  dominantColorHex: string;
  dominantColorName: string;
  colorHistogram: number[];
}> {
  try {
    const image = sharp(buffer);
    const meta = await image.metadata();
    const { data } = await image
      .clone()
      .resize(16, 16, { fit: 'cover' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let totalWeight = 0;
    // 64-bin center-weighted 3D RGB histogram (4x4x4) so foreground item dominates background
    const bins = new Array<number>(64).fill(0);

    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const i = (y * 16 + x) * 3;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const inCenter = x >= 4 && x < 12 && y >= 4 && y < 12;
        const weight = inCenter ? 4 : 1;
        rSum += r * weight;
        gSum += g * weight;
        bSum += b * weight;
        totalWeight += weight;
        const rBin = Math.min(3, Math.floor(r / 64));
        const gBin = Math.min(3, Math.floor(g / 64));
        const bBin = Math.min(3, Math.floor(b / 64));
        bins[rBin * 16 + gBin * 4 + bBin] += weight;
      }
    }

    const avgR = Math.round(rSum / Math.max(1, totalWeight));
    const avgG = Math.round(gSum / Math.max(1, totalWeight));
    const avgB = Math.round(bSum / Math.max(1, totalWeight));
    const hex = `#${[avgR, avgG, avgB].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    const normBins = bins.map((count) => Number((count / Math.max(1, totalWeight)).toFixed(4)));

    return {
      width: meta.width ?? null,
      height: meta.height ?? null,
      dominantColorHex: hex,
      dominantColorName: mapRgbToColorName(avgR, avgG, avgB),
      colorHistogram: normBins,
    };
  } catch {
    throw new AppError('Uploaded file could not be decoded as a valid image.', 400, 'INVALID_IMAGE');
  }
}

export async function validateAndStoreImage(
  file: { buffer: Buffer; originalname: string; mimetype: string; size: number },
  reportType: 'lost' | 'found',
  reportId: string
): Promise<StoredImageResult> {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('Empty image file provided.', 400, 'EMPTY_IMAGE');
  }

  if (file.buffer.length > MAX_FILE_SIZE_BYTES) {
    throw new AppError('Image exceeds maximum allowed size of 5 MB.', 400, 'IMAGE_TOO_LARGE');
  }

  const detectedMime = detectMimeFromMagicBytes(file.buffer);
  if (!detectedMime || !ALLOWED_MIME_TYPES.has(detectedMime)) {
    throw new AppError(
      'Unsupported or invalid image format. Allowed formats: JPEG, PNG, WEBP.',
      400,
      'UNSUPPORTED_IMAGE_TYPE'
    );
  }

  const visual = await extractVisualMetadata(file.buffer);
  const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
  const fileName = `${uuidv4()}.${ext}`;
  const relativePath = `item-images/${reportType}/${reportId}/${fileName}`;

  const supabase = getSupabaseClient();
  if (supabase) {
    const { error } = await supabase.storage
      .from(env.supabaseStorageBucket)
      .upload(relativePath, file.buffer, {
        contentType: detectedMime,
        upsert: false,
      });

    if (error) {
      throw new AppError(`Supabase image upload failed: ${error.message}`, 502, 'STORAGE_UPLOAD_FAILED');
    }

    const { data: pub } = supabase.storage.from(env.supabaseStorageBucket).getPublicUrl(relativePath);

    return {
      storageProvider: 'supabase',
      storagePath: relativePath,
      publicUrl: pub.publicUrl,
      originalFilename: path.basename(file.originalname),
      mimeType: detectedMime,
      fileSizeBytes: file.buffer.length,
      ...visual,
      normalizedBuffer: file.buffer,
    };
  }

  // Local secure disk storage fallback
  const fullPath = path.join(env.uploadDir, relativePath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, file.buffer);

  return {
    storageProvider: 'local',
    storagePath: relativePath,
    publicUrl: `/api/uploads/${relativePath}`,
    originalFilename: path.basename(file.originalname),
    mimeType: detectedMime,
    fileSizeBytes: file.buffer.length,
    ...visual,
    normalizedBuffer: file.buffer,
  };
}

export async function deleteStoredImage(storageProvider: string, storagePath: string): Promise<void> {
  if (storageProvider === 'supabase') {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.storage.from(env.supabaseStorageBucket).remove([storagePath]);
    }
    return;
  }

  const fullPath = path.resolve(env.uploadDir, storagePath);
  if (fullPath.startsWith(path.resolve(env.uploadDir)) && fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}
