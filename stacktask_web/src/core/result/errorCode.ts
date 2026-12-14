export type ErrorCode =
  | { code: 'db_error'; message: string }
  | { code: 'not_found'; message: string }
  | { code: 'validation'; message: string }
  | { code: 'conflict'; message: string }
  | { code: 'auth_error'; message: string; status?: number }
  | { code: 'network_error'; message: string; status?: number }
  | { code: 'unknown'; message: string };

export function dbError(message: string): ErrorCode {
  return { code: 'db_error', message };
}
export function notFound(message: string): ErrorCode {
  return { code: 'not_found', message };
}
export function validation(message: string): ErrorCode {
  return { code: 'validation', message };
}
export function authError(message: string, status?: number): ErrorCode {
  return { code: 'auth_error', message, status };
}
export function networkError(message: string, status?: number): ErrorCode {
  return { code: 'network_error', message, status };
}
