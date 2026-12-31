import { groupRepository } from '../repositories/groupRepository';
import { stateRepository } from '../repositories/stateRepository';

export const groupService = {
  async list() {
    return groupRepository.list();
  },

  async create(name: string) {
    return groupRepository.create(name);
  },

  async rename(id: string, name: string) {
    return groupRepository.rename(id, name);
  },

  async remove(id: string) {
    const res = await groupRepository.remove(id);
    if (res.ok) {
      // state repository already normalizes selection on delete; keep call safe.
      const state = await stateRepository.get();
      if (state.ok && state.value.selected_group_id === id) {
        await stateRepository.setSelectedGroup('default-group');
      }
    }
    return res;
  },

  async ensureDefault() {
    return groupRepository.ensureDefault();
  },
};
