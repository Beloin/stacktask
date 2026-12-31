import { beforeEach, describe, expect, it } from 'vitest';
import { db, ensureDefaultState } from '../../../src/core/db/database';
import { groupService, wallpaperService } from '../../../src/core/services';
import { DEFAULT_GROUP_ID } from '../../../src/core/models';
import { wallpaperRepository } from '../../../src/core/repositories/wallpaperRepository';

async function resetDb() {
  await db.open();
  await Promise.all([
    db.tasks.clear(), db.notes.clear(), db.task_changes.clear(), db.sync_changes.clear(),
    db.group_sync.clear(), db.main_state.clear(), db.wallpaper_blobs.clear(), db.task_groups.clear(),
  ]);
  await ensureDefaultState();
}

describe('wallpaper service (web blob adapter)', () => {
  beforeEach(async () => { await resetDb(); });

  it('stores uploaded image as appblob URI and loads blob', async () => {
    const g = await groupService.ensureDefault();
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'wall.png', { type: 'image/png' });
    const set = await wallpaperService.setWallpaper(g.value, file);
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.value.wallpaper_uri?.startsWith('appblob://')).toBe(true);
    const loaded = await wallpaperRepository.getBlob(set.value.wallpaper_uri!);
    expect(loaded.ok).toBe(true);
    expect(loaded.ok && !!loaded.value).toBe(true);
  });

  it('remove clears uri and deletes blob', async () => {
    const g = await groupService.ensureDefault();
    if (!g.ok) return;
    const file = new File([new Uint8Array([1, 2, 3])], 'wall.png', { type: 'image/png' });
    const set = await wallpaperService.setWallpaper(g.value, file);
    if (!set.ok) return;
    const uri = set.value.wallpaper_uri!;
    const removed = await wallpaperService.removeWallpaper(set.value);
    expect(removed.ok && removed.value.wallpaper_uri).toBeNull();
    const loaded = await wallpaperRepository.getBlob(uri);
    expect(loaded.ok && loaded.value).toBeUndefined();
  });

  it('replacing wallpaper deletes previous blob', async () => {
    const g = await groupService.ensureDefault();
    if (!g.ok) return;
    const a = await wallpaperService.setWallpaper(g.value, new File([new Uint8Array([1])], 'a.png', { type: 'image/png' }));
    if (!a.ok) return;
    const oldUri = a.value.wallpaper_uri!;
    const b = await wallpaperService.setWallpaper(a.value, new File([new Uint8Array([2])], 'b.png', { type: 'image/png' }));
    if (!b.ok) return;
    expect(b.value.wallpaper_uri).not.toBe(oldUri);
    const oldBlob = await wallpaperRepository.getBlob(oldUri);
    expect(oldBlob.ok && oldBlob.value).toBeUndefined();
  });

  it('updates blur/darkening settings', async () => {
    const g = await groupService.ensureDefault();
    if (!g.ok) return;
    const updated = await wallpaperService.updateSettings(g.value, { blurEnabled: true, blurStrength: 12, darkening: 0.4 });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.value.blur_enabled).toBe(true);
    expect(updated.value.blur_strength).toBe(12);
    expect(updated.value.darkening).toBe(0.4);
    const reloaded = await groupService.list();
    const found = reloaded.ok ? reloaded.value.find((x) => x.id === DEFAULT_GROUP_ID) : undefined;
    expect(found?.blur_enabled).toBe(true);
  });

  it('rejects non-image file', async () => {
    const g = await groupService.ensureDefault();
    if (!g.ok) return;
    const bad = await wallpaperService.setWallpaper(g.value, new File(['x'], 'x.txt', { type: 'text/plain' }));
    expect(bad.ok).toBe(false);
  });
});
