import { wallpaperRepository, isAppBlobUri } from '../repositories/wallpaperRepository';
import { ok, err, validation, type Result, type ErrorCode } from '../result';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_DIM = 1920;

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load image'));
      el.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareImage(file: File): Promise<Result<{ blob: Blob; mime: string }, ErrorCode>> {
  if (!file.type.startsWith('image/')) return err(validation('Wallpaper must be an image file'));
  if (typeof document === 'undefined') return ok({ blob: file, mime: file.type || 'image/png' });
  try {
    const img = await loadImage(file);
    const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return ok({ blob: file, mime: file.type || 'image/png' });
    ctx.drawImage(img, 0, 0, width, height);
    const mime = 'image/jpeg';
    const encode = (quality: number) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))), mime, quality);
    });
    let blob = await encode(0.82);
    if (blob.size > MAX_BYTES) blob = await encode(0.68);
    return ok({ blob, mime });
  } catch {
    return ok({ blob: file, mime: file.type || 'application/octet-stream' });
  }
}

export const fileService = {
  isSupportedUri(uri: string | null | undefined): boolean {
    return uri == null || isAppBlobUri(uri);
  },

  async uploadImage(file: File): Promise<Result<{ uri: string }, ErrorCode>> {
    const prepared = await prepareImage(file);
    if (!prepared.ok) return prepared;
    return wallpaperRepository.putBlob(prepared.value.blob, prepared.value.mime);
  },

  async readBlob(uri: string): Promise<Result<Blob | undefined, ErrorCode>> {
    return wallpaperRepository.getBlob(uri);
  },

  async deleteImage(uri: string | null | undefined): Promise<Result<void, ErrorCode>> {
    return wallpaperRepository.deleteByUri(uri);
  },

  async createObjectUrl(uri: string): Promise<Result<string | null, ErrorCode>> {
    const blobRes = await this.readBlob(uri);
    if (!blobRes.ok) return blobRes;
    if (!blobRes.value) return ok(null);
    return ok(URL.createObjectURL(blobRes.value));
  },
};
