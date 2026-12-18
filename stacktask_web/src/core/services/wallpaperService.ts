import { groupRepository } from '../repositories/groupRepository';
import { fileService } from './fileService';
import { isAppBlobUri } from '../repositories/wallpaperRepository';
import { type Result, type ErrorCode } from '../result';
import type { TaskGroup } from '../models';

export interface WallpaperSettings {
  blurEnabled: boolean;
  blurStrength: number;
  darkening: number;
}

function clampSettings(s: WallpaperSettings): WallpaperSettings {
  return {
    blurEnabled: !!s.blurEnabled,
    blurStrength: Math.min(25, Math.max(0, Math.round(s.blurStrength))),
    darkening: Math.min(0.9, Math.max(0, Number(s.darkening))),
  };
}

export const wallpaperService = {
  isSupportedUri(uri: string | null | undefined): boolean {
    return uri == null || isAppBlobUri(uri);
  },

  async setWallpaper(group: TaskGroup, file: File): Promise<Result<TaskGroup, ErrorCode>> {
    const stored = await fileService.uploadImage(file);
    if (!stored.ok) return stored;
    const oldUri = group.wallpaper_uri;
    const updated = await groupRepository.update({ ...group, wallpaper_uri: stored.value.uri });
    if (!updated.ok) {
      await fileService.deleteImage(stored.value.uri);
      return updated;
    }
    if (oldUri && oldUri !== stored.value.uri) await fileService.deleteImage(oldUri);
    return updated;
  },

  async removeWallpaper(group: TaskGroup): Promise<Result<TaskGroup, ErrorCode>> {
    const oldUri = group.wallpaper_uri;
    const updated = await groupRepository.update({ ...group, wallpaper_uri: null });
    if (!updated.ok) return updated;
    await fileService.deleteImage(oldUri);
    return updated;
  },

  async updateSettings(group: TaskGroup, settings: WallpaperSettings): Promise<Result<TaskGroup, ErrorCode>> {
    const s = clampSettings(settings);
    return groupRepository.update({
      ...group,
      blur_enabled: s.blurEnabled,
      blur_strength: s.blurStrength,
      darkening: s.darkening,
    });
  },

  async loadObjectUrl(uri: string): Promise<Result<string | null, ErrorCode>> {
    return fileService.createObjectUrl(uri);
  },
};
