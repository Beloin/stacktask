import { v4 as uuidv4 } from 'uuid';
import { diaryRepository } from '../repositories/diaryRepository';
import type { DiaryEntry } from '../models';
import { formatLocalDay, isValidDay } from '../models';
import { err, validation, type Result, type ErrorCode } from '../result';

export const diaryService = {
  async listByDay(day: string): Promise<Result<DiaryEntry[], ErrorCode>> {
    if (!isValidDay(day)) return err(validation('Invalid day'));
    return diaryRepository.listByDay(day);
  },

  async create(content: string, day: string = formatLocalDay(new Date())): Promise<Result<DiaryEntry, ErrorCode>> {
    const body = content.trim();
    if (!body) return err(validation('Entry content is required'));
    if (!isValidDay(day)) return err(validation('Invalid day'));
    const entry: DiaryEntry = {
      id: uuidv4(),
      day,
      content: body,
      created_at: new Date().toISOString(),
      updated_at: null,
      deleted_at: null,
    };
    return diaryRepository.insert(entry);
  },

  async update(entry: DiaryEntry, content: string): Promise<Result<DiaryEntry, ErrorCode>> {
    const body = content.trim();
    if (!body) return err(validation('Entry content is required'));
    if (entry.deleted_at !== null) return err(validation('Cannot update deleted entry'));
    return diaryRepository.update({ ...entry, content: body, updated_at: new Date().toISOString() });
  },

  async remove(entry: DiaryEntry): Promise<Result<void, ErrorCode>> {
    return diaryRepository.softDelete(entry);
  },
};
