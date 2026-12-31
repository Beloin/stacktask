export interface TaskGroup {
  id: string;
  name: string;
  created_at: string;
  wallpaper_uri: string | null;
  blur_enabled: boolean;
  blur_strength: number;
  darkening: number;
}

export const DEFAULT_GROUP_ID = 'default-group';
export const DEFAULT_GROUP_NAME = 'Default';

export function createDefaultGroup(now = new Date().toISOString()): TaskGroup {
  return {
    id: DEFAULT_GROUP_ID,
    name: DEFAULT_GROUP_NAME,
    created_at: now,
    wallpaper_uri: null,
    blur_enabled: false,
    blur_strength: 0,
    darkening: 0,
  };
}
