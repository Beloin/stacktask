import { stateRepository } from '../repositories/stateRepository';

export const stateService = {
  async get() {
    return stateRepository.get();
  },
  async setSelectedGroup(groupId: string) {
    return stateRepository.setSelectedGroup(groupId);
  },
  async setArchiveGroupFilter(groupId: string | null) {
    return stateRepository.setArchiveGroupFilter(groupId);
  },
};
