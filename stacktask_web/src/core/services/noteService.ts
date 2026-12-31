import { noteRepository } from '../repositories/noteRepository';
import type { Note } from '../models';
import { err, validation, type Result, type ErrorCode } from '../result';

export const noteService = {
  async list(groupId: string) {
    return noteRepository.listByGroup(groupId);
  },

  async create(groupId: string, title: string, content: string) {
    if (!title.trim() && !content.trim()) return err(validation('Note title or content is required'));
    return noteRepository.create(groupId, title, content);
  },

  async update(note: Note, title: string, content: string): Promise<Result<Note, ErrorCode>> {
    if (!title.trim() && !content.trim()) return err(validation('Note title or content is required'));
    return noteRepository.update({ ...note, title: title.trim() || 'Untitled', content });
  },

  async remove(note: Note) {
    return noteRepository.remove(note);
  },

  async reorder(groupId: string, orderedIds: string[]) {
    return noteRepository.reorder(groupId, orderedIds);
  },
};
