import { defineConfig } from 'cypress';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

const dbUrl = process.env.CYPRESS_DB_URL ?? 'postgres://stacktask:stacktask@localhost:55432/stacktask?sslmode=disable';
const apiUrl = process.env.CYPRESS_API_URL ?? 'http://localhost:18081';
const jwtSecret = process.env.CYPRESS_JWT_SECRET ?? 'e2e-test-secret';

function sql(query: string): string {
  return execFileSync(
    'psql',
    [dbUrl, '-X', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-c', query],
    { encoding: 'utf8' },
  ).trim();
}

function text(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function base64url(value: Buffer | string): string {
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function mintAccessToken(user: { id: string; email: string; name: string }, ttlSeconds: number): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({
    sub: user.id,
    email: user.email,
    name: user.name,
    iat: now,
    exp: now + ttlSeconds,
  }));
  const unsigned = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret).update(unsigned).digest();
  return `${unsigned}.${base64url(signature)}`;
}

interface SeedUser {
  id: string;
  email: string;
  name: string;
}

interface ServerGroupArgs {
  userId: string;
  name: string;
  id?: string;
  version?: number;
}

interface ServerTaskArgs {
  id: string;
  userId: string;
  groupId: string;
  title: string;
  description?: string;
  tag?: string;
  status?: string;
  position?: number;
  version?: number;
}

interface UpdateTaskArgs {
  id: string;
  title: string;
  version: number;
}

interface ServerDiaryEntryArgs {
  id: string;
  userId: string;
  day: string;
  content: string;
  version?: number;
}

interface UpdateDiaryEntryArgs {
  id: string;
  content: string;
  version: number;
}

function groupIdByName(userId: string, name: string): string {
  return sql(`SELECT id FROM groups WHERE user_id=${text(userId)} AND name=${text(name)} LIMIT 1;`);
}

function groupVersion(groupId: string): number {
  return Number(sql(`SELECT version FROM groups WHERE id=${text(groupId)};`));
}

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:5173',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    downloadsFolder: 'cypress/downloads',
    video: false,
    screenshotOnRunFailure: true,
    defaultCommandTimeout: 10000,
    requestTimeout: 10000,
    setupNodeEvents(on, config) {
      on('task', {
        sql(query: string) {
          return sql(query);
        },
        resetDb() {
          sql('TRUNCATE sync_requests, refresh_tokens, task_moves, notes, tasks, groups, diary_entries, diary_day_sync, users CASCADE;');
          return null;
        },
        seedSession(input?: SeedUser) {
          const user: SeedUser = input ?? {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'e2e@example.com',
            name: 'E2E User',
          };
          const refreshToken = randomUUID();
          sql(
            `INSERT INTO users (id, sub, email, name) VALUES (${text(user.id)}, ${text(user.id)}, ${text(user.email)}, ${text(user.name)}) ` +
            `ON CONFLICT (sub) DO UPDATE SET email=EXCLUDED.email, name=EXCLUDED.name;`,
          );
          sql(
            `INSERT INTO groups (id, user_id, name, created_at, version, order_version, note_order_version, is_default) ` +
            `VALUES (${text(randomUUID())}, ${text(user.id)}, 'Default', now(), 0, 0, 0, true) ` +
            `ON CONFLICT (user_id, name) DO NOTHING;`,
          );
          sql(
            `INSERT INTO refresh_tokens (id, user_id, expires_at, revoked) ` +
            `VALUES (${text(refreshToken)}, ${text(user.id)}, now() + interval '30 days', false);`,
          );
          return {
            access_token: mintAccessToken(user, Number(process.env.CYPRESS_ACCESS_TTL ?? 900)),
            refresh_token: refreshToken,
            user,
            default_group_id: groupIdByName(user.id, 'Default'),
          };
        },
        createServerGroup(args: ServerGroupArgs) {
          const id = args.id ?? randomUUID();
          const version = args.version ?? 1;
          sql(
            `INSERT INTO groups (id, user_id, name, created_at, version, order_version, note_order_version, is_default) ` +
            `VALUES (${text(id)}, ${text(args.userId)}, ${text(args.name)}, now(), ${version}, ${version}, ${version}, false) ` +
            `ON CONFLICT (user_id, name) DO UPDATE SET version=GREATEST(groups.version, EXCLUDED.version), ` +
            `order_version=GREATEST(groups.order_version, EXCLUDED.order_version), ` +
            `note_order_version=GREATEST(groups.note_order_version, EXCLUDED.note_order_version);`,
          );
          return id;
        },
        insertServerTask(args: ServerTaskArgs) {
          const version = args.version ?? 1;
          const status = args.status ?? 'doing';
          sql(
            `INSERT INTO tasks (id, user_id, group_id, title, description, tag, priority, status, position, created_at, creation_version, last_change_version, deleted) ` +
            `VALUES (${text(args.id)}, ${text(args.userId)}, ${text(args.groupId)}, ${text(args.title)}, ` +
            `${text(args.description ?? '')}, ${text(args.tag ?? 'general')}, 1, ${text(status)}, ${args.position ?? 0}, ` +
            `now(), ${version}, ${version}, false) ON CONFLICT (id) DO NOTHING;`,
          );
          sql(
            `UPDATE groups SET version=GREATEST(version, ${version}), ` +
            `order_version=GREATEST(order_version, ${version}) WHERE id=${text(args.groupId)};`,
          );
          return args.id;
        },
        updateServerTaskTitle(args: UpdateTaskArgs) {
          sql(`UPDATE tasks SET title=${text(args.title)}, last_change_version=${args.version} WHERE id=${text(args.id)};`);
          sql(
            `UPDATE groups SET version=GREATEST(version, ${args.version}) ` +
            `WHERE id=(SELECT group_id FROM tasks WHERE id=${text(args.id)});`,
          );
          return null;
        },
        getGroupIdByName(args: { userId: string; name: string }) {
          return groupIdByName(args.userId, args.name);
        },
        getGroupVersion(args: { groupId: string }) {
          return groupVersion(args.groupId);
        },
        getTaskTitle(args: { id: string }) {
          return sql(`SELECT title FROM tasks WHERE id=${text(args.id)};`);
        },
        listTasks() {
          const rows = sql('SELECT id, group_id, title, status, position FROM tasks WHERE deleted=false ORDER BY position;');
          if (!rows) return [];
          return rows.split('\n').filter(Boolean).map((line) => {
            const [id, group_id, title, status, position] = line.split('|');
            return { id, group_id, title, status, position: Number(position) };
          });
        },
        listGroups() {
          const rows = sql('SELECT id, user_id, name, is_default FROM groups ORDER BY created_at;');
          if (!rows) return [];
          return rows.split('\n').filter(Boolean).map((line) => {
            const [id, user_id, name, is_default] = line.split('|');
            return { id, user_id, name, is_default: is_default === 't' };
          });
        },
        insertServerDiaryEntry(args: ServerDiaryEntryArgs) {
          const version = args.version ?? 1;
          sql(
            `INSERT INTO diary_entries (id, user_id, day, content, created_at, creation_version, last_change_version, deleted) ` +
            `VALUES (${text(args.id)}, ${text(args.userId)}, ${text(args.day)}, ${text(args.content)}, ` +
            `now(), ${version}, ${version}, false) ON CONFLICT (id) DO NOTHING;`,
          );
          sql(
            `INSERT INTO diary_day_sync (user_id, day, version) VALUES (${text(args.userId)}, ${text(args.day)}, ${version}) ` +
            `ON CONFLICT (user_id, day) DO UPDATE SET version=GREATEST(diary_day_sync.version, EXCLUDED.version);`,
          );
          return args.id;
        },
        updateServerDiaryEntryContent(args: UpdateDiaryEntryArgs) {
          sql(
            `UPDATE diary_entries SET content=${text(args.content)}, updated_at=now(), last_change_version=${args.version} ` +
            `WHERE id=${text(args.id)};`,
          );
          sql(
            `UPDATE diary_day_sync SET version=GREATEST(version, ${args.version}) ` +
            `WHERE user_id=(SELECT user_id FROM diary_entries WHERE id=${text(args.id)}) ` +
            `AND day=(SELECT day FROM diary_entries WHERE id=${text(args.id)});`,
          );
          return null;
        },
        getDiaryEntryContent(args: { id: string }) {
          return sql(`SELECT content FROM diary_entries WHERE id=${text(args.id)};`);
        },
        getDiaryDayVersion(args: { userId: string; day: string }) {
          return Number(sql(`SELECT version FROM diary_day_sync WHERE user_id=${text(args.userId)} AND day=${text(args.day)};`) || '0');
        },
      });
      return config;
    },
  },
  env: {
    apiUrl,
    jwtSecret,
  },
});
