import { db, ensureDefaultState } from '../db/database';
import type { MainState } from '../models';
import { ok, err, dbError, type Result, type ErrorCode } from '../result';

const KEY = 'main';

export const stateRepository = {
  async get(): Promise<Result<MainState, ErrorCode>> {
    try {
      await ensureDefaultState();
      const state = await db.main_state.get(KEY);
      if (state) return ok(state);
      const fresh: MainState = { key: KEY, selected_group_id: 'default-group', archive_group_filter: null };
      await db.main_state.put(fresh);
      return ok(fresh);
    } catch (e) {
      return err(dbError(`Failed to get state: ${String(e)}`));
    }
  },

  async setSelectedGroup(groupId: string): Promise<Result<void, ErrorCode>> {
    try {
      const current = await this.get();
      if (!current.ok) return current;
      await db.main_state.put({ ...current.value, selected_group_id: groupId });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to set selected group: ${String(e)}`));
    }
  },

  async setArchiveGroupFilter(groupId: string | null): Promise<Result<void, ErrorCode>> {
    try {
      const current = await this.get();
      if (!current.ok) return current;
      await db.main_state.put({ ...current.value, archive_group_filter: groupId });
      return ok(undefined);
    } catch (e) {
      return err(dbError(`Failed to set archive filter: ${String(e)}`));
    }
  },
};
