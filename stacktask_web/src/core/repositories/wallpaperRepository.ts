import { v4 as uuidv4 } from 'uuid';
import { db } from '../db/database';
import { ok, err, dbError, validation, type Result, type ErrorCode } from '../result';

export const APP_BLOB_PREFIX = 'appblob://';

export function isAppBlobUri(uri: string | null | undefined): uri is string {
  return typeof uri === 'string' && uri.startsWith(APP_BLOB_PREFIX);
}

export function appBlobIdFromUri(uri: string): string {
  return uri.slice(APP_BLOB_PREFIX.length);
}

export const wallpaperRepository = {
  async putBlob(blob: Blob, mime: string): Promise<Result<{ uri: string }, ErrorCode>> {
    try {
      if (blob.size > 5 * 1024 * 1024) return err(validation('Image too large after compression (max 5MB)'));
      const id = uuidv4();
      await db.wallpaper_blobs.put({ id, blob, mime, updated_at: new Date().toISOString() });
      return ok({ uri: `${APP_BLOB_PREFIX}${id}` });
    } catch (e) {
      return err(dbError(`Failed to store wallpaper: ${String(e)}`));
    }
  },

  async getBlob(uri: string): Promise<Result<Blob | undefined, ErrorCode>> {
    try {
      if (!isAppBlobUri(uri)) return err(validation('Unsupported wallpaper URI'));
      const row = await db.wallpaper_blobs.get(appBlobIdFromUri(uri));
      return ok(row?.blob);
    } catch (e) {
      return err(dbError(`Failed to read wallpaper: ${String(e)}`));
    }
  },

  async deleteByUri(uri: string | null | undefined): Promise<Result<void, ErrorCode>> {
    try {
      if (!isAppBlobUri(uri)) return ok(undefined);
      await db.wallpaper_blobs.delete(appBlobIdFromUri(uri));
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to delete wallpaper: ${String(e)}`));
    }
  },
};
