import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { publicSources, sources } from './sources.mjs';
import { collectAccount, readAccounts } from './snapshots.mjs';

const port = Number(process.env.PORT ?? 8783);
const host = '127.0.0.1';
const configuredInterval = Number(process.env.SYNC_MINUTES ?? 60);
const interval = Number.isFinite(configuredInterval) ? Math.min(1440, Math.max(15, configuredInterval)) : 60;
const directory = new URL('data/', import.meta.url);
const active = new Map();
const states = {};
const assets = {
  '/': { file: 'index.html', type: 'text/html' },
  '/style.css': { file: 'style.css', type: 'text/css' },
  '/app.js': { file: 'app.js', type: 'text/javascript' },
  '/analytics.mjs': { file: 'analytics.mjs', type: 'text/javascript' },
  '/growth.mjs': { file: 'growth.mjs', type: 'text/javascript' }
};

await mkdir(directory, { recursive: true });
for (const source of Object.keys(sources)) {
  try { states[source] = JSON.parse(await readFile(new URL(`${source}.json`, directory), 'utf8')); }
  catch { states[source] = {}; }
}

function send(response, status, value, type = 'application/json') {
  response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'" });
  response.end(type === 'application/json' ? JSON.stringify(value) : value);
}

async function persist(source, state) {
  const temporary = new URL(`${randomUUID()}.tmp`, directory);
  try {
    await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
    await rename(temporary, new URL(`${source}.json`, directory));
  } finally {
    await rm(temporary, { force: true });
  }
}

async function collect(source) {
  const next = await collectAccount(sources[source], states[source]);
  try { await persist(source, next); }
  catch { next.error = 'Не удалось сохранить снимок на диск.'; }
  states[source] = next;
  console.log(new Date().toISOString(), source, next.error ?? `материалов ${next.items.length}, подписчиков ${next.followers ?? '—'}`);
}

function start(source, immediately = false) {
  if (active.has(source)) return 'running';
  const last = Date.parse(states[source]?.attemptAt);
  if (!immediately && Date.now() - last < 90_000) return 'recent';
  const task = collect(source).finally(() => active.delete(source));
  active.set(source, task);
  return 'started';
}

const server = createServer(async (request, response) => {
  // The dashboard binds to loopback. Reject unexpected Host values for local write requests.
  const hostHeader = request.headers.host;
  if (![`${host}:${port}`, `localhost:${port}`].includes(hostHeader)) return send(response, 403, { error: 'Forbidden host' });
  const { pathname } = new URL(request.url, `http://${host}:${port}`);
  if (request.method === 'POST' && pathname === '/refresh') {
    if (request.headers['x-dashboard-refresh'] !== '1') return send(response, 403, { error: 'Forbidden' });
    const results = Object.fromEntries(Object.keys(sources).map((source) => [source, start(source)]));
    return send(response, 202, results);
  }
  if (request.method !== 'GET') return send(response, 405, { error: 'Method not allowed' });
  if (pathname === '/data') return send(response, 200, { accounts: readAccounts(states, active), sources: publicSources, interval });
  if (!Object.hasOwn(assets, pathname)) return send(response, 404, { error: 'Not found' });
  const { file, type } = assets[pathname];
  try { return send(response, 200, await readFile(new URL(`public/${file}`, import.meta.url)), type); }
  catch { return send(response, 503, { error: 'Не удалось прочитать файл интерфейса.' }); }
});

function tick() {
  for (const source of Object.keys(sources)) start(source);
}

server.listen(port, host, () => {
  console.log(`Dashboard: http://${host}:${port}`);
  for (const source of Object.keys(sources)) start(source, true);
});
const timer = setInterval(tick, interval * 60_000).unref();
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { clearInterval(timer); server.close(); });
}
