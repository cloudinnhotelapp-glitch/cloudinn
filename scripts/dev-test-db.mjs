// Runs the local development servers (API and web, with hot reload) on the local TEST database instead of the
// development database in .env (owner request 2026-12-06: "use test database for locally run").
//   pnpm dev:testdb
// - DATABASE_URL is taken from TEST_DATABASE_URL in the root .env; anything whose name does not end in "_test" is refused.
//   .env itself is not changed, and the connection string is never printed.
// - Uploaded files use the same throwaway folder as the browser tests, so tutorials published there play here too.
// - WhatsApp messages go to the local stand-in (apps/web/e2e/fake-whatsapp-server.mjs), never to Meta.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '.env');
const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
const url = process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL ?? '';
let name = '';
try {
  name = decodeURIComponent(new URL(url).pathname.slice(1));
} catch {
  // Handled below.
}
if (!name.endsWith('_test')) {
  console.error('TEST_DATABASE_URL in .env must point to a database whose name ends in "_test". Nothing was started.');
  process.exit(1);
}
console.log(`Starting the dev servers on the test database "${name}" (http://localhost:3000).`);

const childEnv = {
  ...process.env,
  DATABASE_URL: url,
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_PATH: path.join(os.tmpdir(), 'cloudinn-e2e-storage'),
  WHATSAPP_GRAPH_BASE_URL: 'http://127.0.0.1:4799/v23.0',
};
const hide = (text) => String(text).replace(/postgres(ql)?:\/\/\S+/g, '<hidden>');
const children = [
  spawn('node apps/web/e2e/fake-whatsapp-server.mjs', { cwd: root, shell: true, env: childEnv }),
  spawn('pnpm --parallel --filter @hms/api --filter @hms/web dev', { cwd: root, shell: true, env: childEnv }),
];
// Stops a child with everything it started (on Windows a plain kill stops only the shell and leaves the ports in use).
const stop = (child) => {
  if (child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  else child.kill();
};
for (const child of children) {
  child.stdout.on('data', (data) => process.stdout.write(hide(data)));
  child.stderr.on('data', (data) => process.stderr.write(hide(data)));
  child.on('exit', (code) => {
    for (const other of children) if (other !== child) stop(other);
    process.exitCode = code ?? 0;
  });
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => children.forEach(stop));
