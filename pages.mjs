import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publicSources, sources } from './sources.mjs';
import { collectAccount, readAccounts } from './snapshots.mjs';

const publicDir = new URL('./public/', import.meta.url);
const outputDir = new URL('./site/', import.meta.url);

async function loadPrevious(path) {
  if (!path) return {};
  try {
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (!data.accounts || typeof data.accounts !== 'object' || Array.isArray(data.accounts)) {
      throw new Error('В предыдущем снимке нет данных по источникам.');
    }
    return data.accounts;
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

export async function writePages(states, output = outputDir) {
  await mkdir(output, { recursive: true });
  const destination = (name) => new URL(name, output);
  const index = await readFile(new URL('index.html', publicDir), 'utf8');
  const html = index
    .replace('<head>', '<head>\n  <meta name="dashboard-mode" content="pages">\n  <meta http-equiv="Content-Security-Policy" content="script-src \'self\'; object-src \'none\'; base-uri \'none\'">')
    .replace('href="/style.css"', 'href="./style.css"')
    .replace('src="/app.js"', 'src="./app.js"');
  const scripts = ['app.js', 'growth.mjs', 'analytics.mjs'];
  await Promise.all([
    writeFile(destination('index.html'), html),
    copyFile(new URL('style.css', publicDir), destination('style.css')),
    ...scripts.map(async (name) => {
      const contents = await readFile(new URL(name, publicDir), 'utf8');
      const script = contents.replace(/(['"])\.\/(analytics|growth)\.mjs\1/g, '$1./$2.js$1');
      await writeFile(destination(name.replace(/\.mjs$/, '.js')), script);
    }),
    writeFile(destination('data.json'), JSON.stringify({ accounts: readAccounts(states), sources: publicSources, interval: 60 }))
  ]);
}

async function main() {
  const previous = await loadPrevious(process.argv[2]);
  const states = Object.fromEntries(await Promise.all(Object.entries(sources).map(async ([id, descriptor]) => {
    const snapshot = await collectAccount(descriptor, previous[id]);
    console.log(id, snapshot.error ?? `Материалов ${snapshot.items.length}`);
    return [id, snapshot];
  })));
  if (Object.values(states).every(({ error, at }) => error && !at)) {
    throw new Error('Источники не ответили, а предыдущего снимка ещё нет. Повторите запуск.');
  }
  await writePages(states);
  console.log(`Сайт собран в ${fileURLToPath(outputDir)}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
