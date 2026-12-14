export type TaskStatus = 'doing' | 'done' | 'ignored';

export interface TaskCard {
  id: string;
  group_id: string;
  title: string;
  description: string;
  tag: string;
  time_estimate: string | null;
  priority: number;
  status: TaskStatus;
  position: number;
  created_at: string;
}

export interface TaskCardInput {
  id?: string;
  group_id: string;
  title: string;
  description?: string;
  tag: string;
  time_estimate?: string | null;
  priority?: number;
  status?: TaskStatus;
  position?: number;
  created_at?: string;
}

export function createTask(input: TaskCardInput): TaskCard {
  return {
    id: input.id ?? '',
    group_id: input.group_id,
    title: input.title,
    description: input.description ?? '',
    tag: input.tag,
    time_estimate: input.time_estimate ?? null,
    priority: input.priority ?? 1,
    status: input.status ?? 'doing',
    position: input.position ?? 0,
    created_at: input.created_at ?? new Date().toISOString(),
  };
}
