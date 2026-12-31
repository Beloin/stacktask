import { v4 as uuidv4 } from 'uuid';
import type { TaskCard, TaskStatus } from '../models';
import { taskRepository, nextDoingPosition } from '../repositories/taskRepository';
import { ok, err, validation, type Result, type ErrorCode } from '../result';

export interface CreateTaskInput {
  groupId: string;
  title: string;
  description?: string;
  tag: string;
  timeEstimate?: string | null;
  priority?: number;
}

export interface UpdateTaskInput {
  title: string;
  description?: string;
  tag: string;
  timeEstimate?: string | null;
  priority?: number;
}

export const taskService = {
  async listDoing(groupId: string) {
    return taskRepository.listByGroup(groupId, 'doing');
  },

  async listArchive(groupId: string | null, status: TaskStatus) {
    return taskRepository.listByStatus(status, groupId);
  },

  async countArchiveAll() {
    return taskRepository.countArchive();
  },

  async create(input: CreateTaskInput): Promise<Result<TaskCard, ErrorCode>> {
    const title = input.title.trim();
    if (!title) return err(validation('Title is required'));
    const tag = input.tag.trim();
    if (!tag) return err(validation('Tag is required'));
    const position = await nextDoingPosition(input.groupId);
    const task: TaskCard = {
      id: uuidv4(),
      group_id: input.groupId,
      title,
      description: input.description?.trim() ?? '',
      tag,
      time_estimate: input.timeEstimate?.trim() || null,
      priority: input.priority ?? 1,
      status: 'doing',
      position,
      created_at: new Date().toISOString(),
    };
    return taskRepository.insert(task);
  },

  async update(task: TaskCard, input: UpdateTaskInput): Promise<Result<TaskCard, ErrorCode>> {
    const title = input.title.trim();
    if (!title) return err(validation('Title is required'));
    const tag = input.tag.trim();
    if (!tag) return err(validation('Tag is required'));
    return taskRepository.update({
      ...task,
      title,
      description: input.description?.trim() ?? '',
      tag,
      time_estimate: input.timeEstimate?.trim() || null,
      priority: input.priority ?? task.priority,
    });
  },

  async complete(task: TaskCard) {
    return taskRepository.setStatus(task, 'done');
  },

  async ignore(task: TaskCard) {
    return taskRepository.setStatus(task, 'ignored');
  },

  async restore(task: TaskCard) {
    return taskRepository.setStatus(task, 'doing');
  },

  async remove(task: TaskCard) {
    return taskRepository.delete(task);
  },

  async reorderDoing(groupId: string, orderedIds: string[]) {
    return taskRepository.reorderDoing(groupId, orderedIds);
  },
};
