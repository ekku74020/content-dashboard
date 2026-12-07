import { itemViewHistory, sourceTrends } from './analytics.mjs';
import { amount, deltaBadge, drawChannelCharts, renderChannelCharts, renderItemTrend, renderOverview, sparkline } from './growth.mjs';

const $ = (id) => document.getElementById(id);
const fmt = new Intl.NumberFormat('ru-RU');
const compactFmt = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const ratingFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Moscow' });
const shortDateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' });
const timeFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
const number = (value) => Number.isFinite(value) ? fmt.format(value) : '—';
const date = (value, formatter = dateFmt) => value && Number.isFinite(Date.parse(value)) ? formatter.format(new Date(value)) : '—';
const safe = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icons = {
  youtube: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="4" stroke="currentColor" stroke-width="1.7"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="5" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3.5" stroke="currentColor" stroke-width="1.7"/><circle cx="16.7" cy="7.6" r="1" fill="currentColor"/></svg>',
  apple: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 16a7 7 0 1 1 10 0M9 13.5a4 4 0 1 1 6 0" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="10" r="1.4" fill="currentColor"/><path d="M10 15.4c0-1 .9-1.6 2-1.6s2 .6 2 1.6l-.6 4c-.2 1-2.6 1-2.8 0z" fill="currentColor"/></svg>',
  spotify: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 10c3.4-1.1 6.7-.7 9 1m-8.3 1.4c2.8-.8 5.3-.4 7.3.8m-6.7 1.5c2-.6 3.9-.3 5.7.7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 15 6-6m-7 8-1 1a3 3 0 0 1-4-4l4-4a3 3 0 0 1 4 0m2 4a3 3 0 0 0 4 0l4-4a3 3 0 0 0-4-4l-1 1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.6"/><path d="M12 11v5m0-8v.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  chevron: '<svg class="chev" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 6 6 6-6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14 5h5v5m0-5-8 8M10 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};

/* ───────── Theme ───────── */
const themeQuery = matchMedia('(prefers-color-scheme: dark)');
function storedTheme() {
  try { return localStorage.getItem('theme'); } catch { return null; }
}
function effectiveTheme() {
  return document.documentElement.dataset.theme ?? (themeQuery.matches ? 'dark' : 'light');
}
function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  const dark = effectiveTheme() === 'dark';
  const toggle = $('theme-toggle');
  toggle.setAttribute('aria-pressed', String(dark));
  toggle.setAttribute('aria-label', dark ? 'Светлая тема' : 'Тёмная тема');
  toggle.title = dark ? 'Светлая тема' : 'Тёмная тема';
  if (!document.documentElement.dataset.theme) document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
applyTheme(storedTheme());
themeQuery.addEventListener('change', () => { if (!storedTheme()) { delete document.documentElement.dataset.theme; applyTheme(null); } });
$('theme-toggle').addEventListener('click', () => {
  const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', next); } catch { /* storage unavailable */ }
  applyTheme(next);
});

/* ───────── State ───────── */
let live = { sources: {}, accounts: {}, interval: 60 };
const published = document.querySelector('meta[name="dashboard-mode"]')?.content === 'pages';
const dataUrl = published ? new URL('./data.json', import.meta.url) : '/data';
let loading = true;
let loadError = false;
let view = 'overview';
let sourceFilter = 'all';
let formatFilter = 'all';
let series = 'views';
let range = 7;
let sort = 'date';
let direction = -1;
let refreshMessage = '';
let refreshPending = false;
let visibleItems = [];
let selectedMaterial = null;
let returnMaterial = null;
let returnTrigger = null;
let channelModel = null;
let channelKey = '';
const materialDialog = $('material-dialog');
const materialKey = ({ source, id }) => `${source}:${id}`;
const formatLabel = ({ source, kind }) => live.sources[source].formats[kind] ?? live.sources[source].label;
const isPodcast = (source) => live.sources[source]?.metrics.includes('duration');
const detailsSources = () => Object.entries(live.sources).filter(([id]) => sourceFilter === 'all' || sourceFilter === id);
const platformClass = (source) => `p-${safe(source?.icon ?? 'default')}`;
const iconOf = (source) => icons[source?.icon] ?? icons.link;
const markupCache = new Map();

function updateMarkup(id, value) {
  if (markupCache.get(id) === value) return;
  $(id).innerHTML = value;
  markupCache.set(id, value);
}

function duration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}

function relativeDay(value) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return '—';
  const days = Math.floor((Date.now() - time) / 86_400_000);
  if (days <= 0) return 'сегодня';
  if (days === 1) return 'вчера';
  if (days < 7) return `${days} дн. назад`;
  if (days < 60) return `${Math.round(days / 7)} нед. назад`;
  return date(value);
}

function itemTotal(items, name) {
  const values = items.map((item) => item[name]).filter(Number.isFinite);
  return values.length ? values.reduce((total, value) => total + value, 0) : null;
}

function allItems() {
  return Object.keys(live.sources).flatMap((source) => (live.accounts[source]?.items ?? []).map((item) => ({ ...item, source })));
}

/* ───────── Routing ───────── */
function readRoute() {
  const [page, requestedSource] = location.hash.slice(1).split('/');
  view = ['details', 'publications', 'connections'].includes(page) ? 'details' : 'overview';
  const selected = view === 'details' && Object.hasOwn(live.sources, requestedSource) ? requestedSource : 'all';
  if (sourceFilter !== selected) formatFilter = 'all';
  sourceFilter = selected;
  $('overview').hidden = view !== 'overview';
  $('details').hidden = view !== 'details';
  const current = view === 'overview' ? 'Обзор' : sourceFilter === 'all' ? 'Все материалы' : live.sources[sourceFilter].label;
  $('current-view').textContent = current;
  document.title = view === 'overview' ? 'Статистика контента' : `${current} · Статистика контента`;
  markNav();
  return page;
}

function markNav() {
  const key = view === 'overview' ? 'overview' : sourceFilter === 'all' ? 'all' : `source:${sourceFilter}`;
  for (const link of document.querySelectorAll('.nav-link')) {
    const linkKey = link.dataset.view ?? `source:${link.dataset.source}`;
    if (linkKey === key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function renderNav() {
  updateMarkup('nav-sources', Object.entries(live.sources).map(([id, source]) => {
    const account = live.accounts[id];
    const marker = account?.error ? '<span class="nav-alert" title="Ошибка сбора"></span>'
      : `<span class="nav-count">${account?.at ? number(account.items.length) : ''}</span>`;
    return `<a class="nav-link ${platformClass(source)}" data-source="${safe(id)}" href="#details/${encodeURIComponent(id)}" title="${safe(source.label)}"><span class="dot" aria-hidden="true"></span><span>${safe(source.label)}</span>${marker}</a>`;
  }).join(''));
  markNav();
}

/* ───────── Status ───────── */
function renderStatus() {
  const accounts = Object.values(live.accounts);
  const running = accounts.some((account) => account.running);
  const latest = accounts.map(({ at }) => at).filter(Boolean).sort().at(-1);
  const busy = loading || refreshPending || running;
  $('refresh').hidden = published;
  $('refresh').disabled = busy;
  $('refresh').classList.toggle('busy', busy);
  let content = '';
  const hasErrors = accounts.some(({ error }) => error);
  if (loadError) content = '<strong>Данные недоступны.</strong> Повторим запрос автоматически.';
  else if (busy) content = published ? 'Загружаем последний опубликованный снимок…' : 'Обновляем данные источников…';
  else if (refreshMessage) content = safe(refreshMessage);
  else if (hasErrors) content = 'Часть источников не обновилась. Показаны последние доступные данные.';
  $('notice').hidden = !content;
  updateMarkup('notice', content ? `${icons.info}<span>${content}</span>` : '');
  $('sync-dot').className = `sync-dot${busy ? ' busy' : loadError || hasErrors ? ' error' : ''}`;
  $('sidebar-status').textContent = latest ? `Обновлено ${date(latest, timeFmt)} МСК` : 'Ожидаем первый сбор';
}

function statusOf(account) {
  if (account.running) return ['Обновляется', ''];
  if (account.error) return ['Ошибка сбора', 'error'];
  if (!account.at) return ['Ожидает первый сбор', ''];
  if (account.profileTotal !== null && account.items.length < account.profileTotal) return ['Неполная выборка', 'partial'];
  return ['Обновлено', 'ok'];
}

/* ───────── Overview ───────── */
function publicationsTile() {
  const items = allItems();
  const since = Date.now() - range * 86_400_000;
  const fresh = items.filter(({ date: published }) => Date.parse(published) >= since);
  const latest = items.map(({ date: published }) => published).filter((value) => Number.isFinite(Date.parse(value))).sort().at(-1);
  const bySource = Object.entries(live.sources).map(([id, source]) => {
    const count = fresh.filter(({ source: itemSource }) => itemSource === id).length;
    return count ? `${safe(source.label)} ${number(count)}` : '';
  }).filter(Boolean).join(' · ');
  return `<article class="kpi">
    <h2 class="kpi-label">Публикации</h2><p class="kpi-value">${number(items.length)}</p>
    <div class="kpi-row"><span class="delta${fresh.length ? ' up' : ''}">${number(fresh.length)}</span><span>новых за ${range} дн.</span></div>
    <p class="kpi-detail">${bySource || (latest ? `Последняя ${safe(relativeDay(latest))}` : 'Материалы ещё не собраны')}</p>
  </article>`;
}

function platformRow(id, source, totalViews) {
  const account = live.accounts[id];
  if (!account) return '';
  const trends = sourceTrends(id, source, account, range);
  const [status, style] = statusOf(account);
  const podcast = isPodcast(id);
  const views = itemTotal(account.items, 'views');
  const stat = (label, value, extra = '') => `<div class="stat"><dt>${label}</dt><dd>${value}${extra}</dd></div>`;
  const stats = [];
  if (source.metrics.includes('followers')) {
    stats.push(stat('Подписчики', number(account.followers), deltaBadge(trends.metrics.followers?.delta)));
  } else if (source.metrics.includes('ratings')) {
    const rating = Number.isFinite(account.rating) ? `${ratingFmt.format(account.rating)} <small>/ 5</small>` : '—';
    stats.push(stat('Рейтинг', rating));
  }
  if (source.metrics.includes('views')) {
    const share = Number.isFinite(views) && totalViews ? Math.round(views / totalViews * 100) : null;
    stats.push(stat('Просмотры', number(views), share !== null ? `<small>${share}%</small>` : ''));
  } else if (source.metrics.includes('ratings')) {
    stats.push(stat('Оценки', number(account.ratingCount), deltaBadge(trends.metrics.ratings?.delta)));
  }
  const latest = account.items.map(({ date: published }) => published).filter((value) => Number.isFinite(Date.parse(value))).sort().at(-1);
  stats.push(stat(podcast ? 'Выпуски' : 'Материалы', account.at ? number(account.items.length) : '—', latest ? `<small>посл. ${safe(relativeDay(latest))}</small>` : ''));
  while (stats.length < 3) stats.push('<div class="stat"></div>');
  const sparkData = trends.daily.length > 1 ? trends.daily : (trends.metrics.views ?? trends.metrics.followers ?? trends.metrics.ratings)?.points ?? [];
  const spark = sparkline(sparkData);
  const sparkLabel = trends.daily.length > 1 ? `Просмотры по дням, ${range} дн.` : spark ? `Динамика за ${range} дн.` : 'История собирается';
  const trend = account.error
    ? `<div class="platform-trend"><span class="platform-error">${safe(status)}</span></div>`
    : `<div class="platform-trend">${spark}<small>${sparkLabel}</small></div>`;
  return `<a class="platform-row ${platformClass(source)}" href="#details/${encodeURIComponent(id)}">
    <div class="platform-id"><span class="platform-badge">${iconOf(source)}</span><div><strong>${safe(source.label)}</strong><span>${safe(source.account ?? '')}</span><span class="status ${style}">${status}</span></div></div>
    <dl class="stats-wrap">${stats.join('')}</dl>${trend}${icons.chevron}</a>`;
}

const titleKey = (title) => String(title ?? '').toLocaleLowerCase('ru').normalize('NFKD')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 6).join(' ');

function renderCoverage() {
  const sources = Object.entries(live.sources);
  const groups = new Map();
  const items = allItems();
  const videoKeys = new Map(items.filter((item) => live.sources[item.source]?.icon === 'youtube').map((item) => [item.id, titleKey(item.title)]));
  const linkedKey = (item) => {
    for (const [, id] of String(item.title ?? '').matchAll(/(?:youtu\.be\/|[?&]v=|shorts\/)([\w-]{11})/g)) if (videoKeys.has(id)) return videoKeys.get(id);
    return null;
  };
  for (const item of items) {
    const key = linkedKey(item) ?? titleKey(item.title);
    if (key.split(' ').length < 2) continue;
    const group = groups.get(key) ?? { title: item.title, date: item.date, items: {} };
    if (!group.items[item.source]) group.items[item.source] = item;
    if ((item.date ?? '') > (group.date ?? '')) group.date = item.date;
    if (live.sources[item.source]?.icon === 'youtube') group.title = item.title;
    groups.set(key, group);
  }
  const list = [...groups.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  if (!list.length) {
    updateMarkup('coverage', `<p class="empty">${loading ? 'Загружаем материалы…' : 'Материалы ещё не собраны.'}</p>`);
    return;
  }
  const multi = list.filter((group) => Object.keys(group.items).length > 1).length;
  const header = sources.map(([, source]) => `<th scope="col" title="${safe(source.label)}"><span class="platform-head ${platformClass(source)}">${iconOf(source)}</span><span class="sr-only">${safe(source.label)}</span></th>`).join('');
  const rows = list.slice(0, 8).map((group) => {
    const cells = sources.map(([id, source]) => {
      const item = group.items[id];
      if (!item) return `<td><span class="cov-cell cov-missing" title="Нет на ${safe(source.label)}">—</span></td>`;
      const value = Number.isFinite(item.views) ? compactFmt.format(item.views) : '✓';
      return `<td><button type="button" class="cov-cell ${platformClass(source)}" data-material="${safe(materialKey(item))}" aria-haspopup="dialog" title="${safe(source.label)} · ${safe(formatLabel(item))}"><span class="dot" aria-hidden="true"></span>${value}</button></td>`;
    }).join('');
    return `<tr><td><span class="cov-title">${safe(group.title)}</span><span class="cov-date">${safe(date(group.date, shortDateFmt))} · ${Object.keys(group.items).length} из ${sources.length}</span></td>${cells}</tr>`;
  }).join('');
  updateMarkup('coverage', `<p class="coverage-summary">${number(multi)} из ${number(list.length)} материалов вышли на нескольких площадках. Сопоставление по названию и ссылкам на ролики.</p>
    <table><thead><tr><th scope="col">Материал</th>${header}</tr></thead><tbody>${rows}</tbody></table>`);
}

function renderTop() {
  const top = allItems().filter(({ views }) => Number.isFinite(views)).sort((a, b) => b.views - a.views).slice(0, 6);
  if (!top.length) {
    updateMarkup('top-materials', `<li class="empty">${loading ? 'Загружаем материалы…' : 'Нет материалов со счётчиком просмотров.'}</li>`);
    return;
  }
  updateMarkup('top-materials', top.map((item) => {
    const source = live.sources[item.source];
    return `<li><div><button type="button" class="material-open" data-material="${safe(materialKey(item))}" aria-haspopup="dialog">${safe(item.title)}</button>
      <div class="top-meta ${platformClass(source)}"><span class="dot" aria-hidden="true"></span>${safe(formatLabel(item))} · ${safe(date(item.date, shortDateFmt))}</div></div>
      <strong>${number(item.views)}</strong></li>`;
  }).join(''));
}

function showOverview() {
  if (view !== 'overview') return;
  const model = renderOverview(live.sources, live.accounts, range, series, publicationsTile());
  const totalViews = model.views.total;
  updateMarkup('platforms', Object.entries(live.sources).map(([id, source]) => platformRow(id, source, totalViews)).join('')
    || `<p class="empty">${loading ? 'Загружаем площадки…' : 'Источники не настроены.'}</p>`);
  renderCoverage();
  renderTop();
}

/* ───────── Platform / materials ───────── */
function sourceTiles(id, source, trends) {
  const account = live.accounts[id];
  if (!account) return '';
  const tile = (label, value, row = '') => `<article class="kpi"><h2 class="kpi-label">${label}</h2><p class="kpi-value">${value}</p>${row ? `<div class="kpi-row">${row}</div>` : ''}</article>`;
  const since = (trend) => Number.isFinite(trend?.delta) ? `${deltaBadge(trend.delta)}<span>с ${safe(date(trend.first, shortDateFmt))}</span>` : '<span>История собирается</span>';
  const tiles = [];
  const profileMetrics = { followers: ['Подписчики', account.followers], views: ['Просмотры', itemTotal(account.items, 'views')],
    likes: ['Лайки', itemTotal(account.items, 'likes')], comments: ['Комментарии', itemTotal(account.items, 'comments')] };
  for (const metric of ['followers', 'views', 'likes', 'comments']) {
    if (!source.metrics.includes(metric)) continue;
    const [label, value] = profileMetrics[metric];
    tiles.push(tile(label, number(value), since(trends?.metrics[metric])));
  }
  if (source.metrics.includes('ratings')) {
    const region = source.ratingRegion ? ` (${safe(source.ratingRegion)})` : '';
    tiles.push(tile(`Рейтинг${region}`, Number.isFinite(account.rating) ? `${ratingFmt.format(account.rating)} / 5` : '—'),
      tile(`Оценки${region}`, number(account.ratingCount), since(trends?.metrics.ratings)));
    if (Number.isFinite(account.reviewCount)) tiles.push(tile(`Отзывы${region}`, number(account.reviewCount), since(trends?.metrics.reviews)));
  }
  const latest = account.items.map(({ date: published }) => published).filter((value) => Number.isFinite(Date.parse(value))).sort().at(-1);
  tiles.push(tile(isPodcast(id) ? 'Выпуски' : 'Материалы', account.at ? number(account.items.length) : '—', latest ? `<span>Последний ${safe(relativeDay(latest))}</span>` : ''));
  return tiles.join('');
}

function sourceBreakdown(id, source, account) {
  const withViews = account.items.filter(({ views }) => Number.isFinite(views));
  if (!withViews.length) return '';
  const grouped = Map.groupBy(withViews, ({ kind }) => kind);
  const byFormat = [...grouped].map(([kind, items]) => ({ label: source.formats[kind] ?? source.label, count: items.length, views: itemTotal(items, 'views') }))
    .sort((a, b) => b.views - a.views);
  const maximum = Math.max(1, ...byFormat.map(({ views }) => views));
  const total = byFormat.reduce((sum, { views }) => sum + views, 0) || 1;
  const formats = byFormat.map(({ label, count, views }) => `<li><div class="format-row"><span>${safe(label)}</span><strong>${number(views)}</strong></div>
    <svg class="bar-track ${platformClass(source)}" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect class="track" width="100" height="6" rx="3"/><rect class="fill" width="${Math.max(1.5, views / maximum * 100).toFixed(2)}" height="6" rx="3"/></svg>
    <small>${Math.round(views / total * 100)}% просмотров · ${number(count)} материалов</small></li>`).join('');
  const top = [...withViews].sort((first, second) => second.views - first.views).slice(0, 5);
  const leaders = top.map((item) => `<li><button type="button" class="material-open" data-material="${safe(materialKey({ ...item, source: id }))}" aria-haspopup="dialog">${safe(item.title)}</button><strong>${number(item.views)}</strong></li>`).join('');
  return `<section class="card breakdown-card"><h3>Просмотры по форматам</h3><p>Какой формат приносит охват</p><ul class="format-breakdown">${formats}</ul></section>
    <section class="card breakdown-card"><h3>Лидеры по просмотрам</h3><p>Текущие счётчики материалов</p><ol class="channel-leaders">${leaders}</ol></section>`;
}

function renderSourceDynamics(id, source, account, model) {
  $('source-dynamics').hidden = !model;
  if (!model) {
    channelModel = null;
    channelKey = '';
    return;
  }
  $('source-dynamics-title').textContent = 'Динамика';
  const metricNote = source.metricNote ? safe(source.metricNote) : 'Снимки публичных показателей по дням, время московское.';
  const help = source.metricHelp ? ` <a href="${safe(source.metricHelp)}" target="_blank" rel="noopener noreferrer">Описание метрик</a>` : '';
  updateMarkup('source-dynamics-note', `${metricNote}${help}`);
  channelModel = model;
  const key = JSON.stringify([id, model]);
  if (key !== channelKey) {
    channelKey = key;
    renderChannelCharts($('channel-charts'), model);
  }
  const breakdown = sourceBreakdown(id, source, account);
  $('channel-breakdown').hidden = !breakdown;
  updateMarkup('channel-breakdown', breakdown);
}

function renderDetailsHead(id, source, account) {
  const badge = $('details-icon');
  const statusNode = $('details-status');
  if (!source) {
    badge.hidden = true;
    statusNode.hidden = true;
    $('details-title').textContent = 'Все материалы';
    updateMarkup('details-subtitle', 'Публикации и выпуски подкаста со всех площадок');
    return;
  }
  badge.hidden = false;
  badge.className = `platform-badge ${platformClass(source)}`;
  if (markupCache.get('details-icon') !== source.icon) { badge.innerHTML = iconOf(source); markupCache.set('details-icon', source.icon); }
  $('details-title').textContent = source.label;
  const checked = account?.at ? ` · проверено ${safe(date(account.at, timeFmt))} МСК` : '';
  updateMarkup('details-subtitle', `<a href="${safe(source.url)}" target="_blank" rel="noopener noreferrer">${safe(source.account ?? source.label)}</a>${checked}`);
  if (account) {
    const [status, style] = statusOf(account);
    statusNode.hidden = false;
    statusNode.className = `status ${style}`;
    statusNode.textContent = status;
  } else statusNode.hidden = true;
}

function renderDetails() {
  const options = [['all', 'Все площадки', null], ...Object.entries(live.sources).map(([id, source]) => [id, source.label, source])];
  $('source-tabs').hidden = sourceFilter !== 'all';
  updateMarkup('source-tabs', options.map(([id, label, source]) => {
    const target = id === 'all' ? '#details' : `#details/${encodeURIComponent(id)}`;
    const dot = source ? `<span class="dot ${platformClass(source)}" aria-hidden="true"></span>` : '';
    return `<a href="${target}" data-source="${safe(id)}">${dot}${safe(label)}</a>`;
  }).join(''));
  for (const link of $('source-tabs').querySelectorAll('[data-source]')) {
    if (link.dataset.source === sourceFilter) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const selected = detailsSources();
  const [id, source] = sourceFilter !== 'all' && selected.length ? selected[0] : [];
  const account = live.accounts[id];
  const model = account && source ? sourceTrends(id, source, account, range) : null;
  renderDetailsHead(id, source, account);
  $('source-cards').hidden = !source;
  updateMarkup('source-cards', source ? sourceTiles(id, source, model) : '');
  const note = source && account ? account.error ?? account.warning ?? (isPodcast(id) ? 'Прослушивания и подписчики недоступны на публичной странице. Их можно посмотреть в кабинете автора подкаста.' : '') : '';
  $('source-note').hidden = !note;
  $('source-note').className = `source-note${account?.error ? ' error' : ''}`;
  if ($('source-note').textContent !== note) $('source-note').textContent = note;
  renderSourceDynamics(id, source, account, model);
  $('publications-title').textContent = source ? `Материалы ${source.label}` : 'Материалы';
  const formats = Object.assign({}, ...selected.map(([, info]) => info.formats));
  $('filters').hidden = Object.keys(formats).length < 2;
  if (formatFilter !== 'all' && !Object.hasOwn(formats, formatFilter)) formatFilter = 'all';
  updateMarkup('filters', [['all', 'Все форматы'], ...Object.entries(formats)].map(([key, label]) =>
    `<button class="filter" type="button" data-filter="${safe(key)}" aria-pressed="${formatFilter === key}">${safe(label)}</button>`).join(''));
  renderTable();
}

function renderTable() {
  const query = $('search').value.trim().toLocaleLowerCase('ru');
  const formats = detailsSources();
  visibleItems = formats.flatMap(([source]) => (live.accounts[source]?.items ?? []).map((item) => ({ ...item, source })))
    .filter((item) => (formatFilter === 'all' || formatFilter === item.kind) && item.title.toLocaleLowerCase('ru').includes(query));
  visibleItems.sort((a, b) => {
    const first = sort === 'date' ? Date.parse(a.date) : a[sort];
    const second = sort === 'date' ? Date.parse(b.date) : b[sort];
    if (!Number.isFinite(first)) return Number.isFinite(second) ? 1 : 0;
    if (!Number.isFinite(second)) return -1;
    return direction * (first - second);
  });
  const podcastFilter = formatFilter === 'all' ? formats.length && formats.every(([id]) => isPodcast(id))
    : formats.some(([id, source]) => isPodcast(id) && Object.hasOwn(source.formats, formatFilter));
  $('rows').closest('table').classList.toggle('podcast-only', !!podcastFilter);
  const mixed = visibleItems.some(({ source }) => isPodcast(source));
  $('sort-views').textContent = podcastFilter ? 'Прослушивания' : mixed ? 'Просмотры / прослушивания' : 'Просмотры';
  for (const column of document.querySelectorAll('[data-sort-key]')) {
    if (column.dataset.sortKey === sort) column.setAttribute('aria-sort', direction < 0 ? 'descending' : 'ascending');
    else column.removeAttribute('aria-sort');
  }
  const rows = visibleItems.map((item) => {
    const podcast = isPodcast(item.source);
    const source = live.sources[item.source];
    const title = `<button type="button" class="material-open" data-material="${safe(materialKey(item))}" aria-haspopup="dialog">${safe(item.title)}</button>`;
    const length = podcast ? `<span class="episode-duration">${duration(item.duration)}</span>` : '';
    return `<tr><td>${title}</td><td><span class="tag ${platformClass(source)}"><span class="dot" aria-hidden="true"></span>${safe(formatLabel(item))}</span>${length}</td><td class="date-cell">${safe(date(item.date))}</td><td><span class="mobile-label">${podcast ? 'Прослушивания' : 'Просмотры'}</span>${number(item.views)}</td><td><span class="mobile-label">Лайки</span>${number(item.likes)}</td><td><span class="mobile-label">Комментарии</span>${number(item.comments)}</td></tr>`;
  });
  const empty = loading ? 'Загружаем материалы…' : query || formatFilter !== 'all' ? 'Подходящих материалов пока нет.' : 'Пока нет сохранённых материалов.';
  const markup = rows.join('') || `<tr><td colspan="${podcastFilter ? 4 : 6}" class="empty-cell">${empty}</td></tr>`;
  if (markupCache.get('rows') !== markup) {
    const focused = document.activeElement?.dataset?.material;
    updateMarkup('rows', markup);
    if (focused && !materialDialog.open) focusMaterial(focused);
  }
  const count = `Всего ${number(visibleItems.length)}`;
  if ($('table-count').textContent !== count) $('table-count').textContent = count;
  if (materialDialog.open && !renderMaterial()) materialDialog.close();
}

function focusMaterial(key) {
  const scope = view === 'overview' ? $('overview') : $('details');
  const opener = scope.querySelector(`[data-material="${CSS.escape(key)}"]`);
  const focus = opener ?? $('source-tabs').querySelector('[aria-current="page"]');
  focus?.focus({ preventScroll: true });
}

/* ───────── Material sheet ───────── */
function renderMaterial() {
  const index = visibleItems.findIndex((item) => materialKey(item) === selectedMaterial);
  if (index < 0) return false;
  const item = visibleItems[index];
  const podcast = isPodcast(item.source);
  const info = live.sources[item.source];
  const kind = $('material-kind');
  kind.className = `tag ${platformClass(info)}`;
  const kindMarkup = `<span class="dot" aria-hidden="true"></span>${safe(formatLabel(item))}`;
  if (kind.innerHTML !== kindMarkup) kind.innerHTML = kindMarkup;
  const labels = {
    'material-position': `${number(index + 1)} из ${number(visibleItems.length)}`,
    'material-date': date(item.date), 'material-title': item.title,
    'material-views-label': podcast ? 'Прослушивания' : 'Просмотры', 'material-views': number(item.views),
    'material-likes-label': podcast ? 'Длительность' : 'Лайки', 'material-likes': podcast ? duration(item.duration) : number(item.likes),
    'material-comments': number(item.comments)
  };
  for (const [id, label] of Object.entries(labels)) {
    const element = $(id);
    if (element.textContent !== label) element.textContent = label;
  }
  $('material-comment-metric').hidden = podcast && item.comments == null;
  const target = URL.parse(item.url);
  const history = $('material-history');
  history.hidden = !info.metrics.includes('views') || !Number.isFinite(item.views);
  if (!history.hidden) renderItemTrend(history, itemViewHistory(live.accounts[item.source], item.id, range));
  const link = $('material-link');
  const origins = info.itemOrigins ?? [new URL(info.url).origin];
  link.hidden = target?.protocol !== 'https:' || !origins.includes(target.origin);
  if (link.hidden) link.removeAttribute('href');
  else {
    link.href = target.href;
    link.innerHTML = `Открыть на ${safe(info.label)}${icons.external}`;
  }
  $('material-previous').setAttribute('aria-disabled', String(index === 0));
  $('material-next').setAttribute('aria-disabled', String(index === visibleItems.length - 1));
  return true;
}

function moveMaterial(step) {
  const index = visibleItems.findIndex((item) => materialKey(item) === selectedMaterial);
  const next = index < 0 ? null : visibleItems[index + step];
  if (!next) return;
  selectedMaterial = materialKey(next);
  renderMaterial();
}

function openMaterial(event) {
  const button = event.target.closest('button[data-material]');
  if (!button) return;
  selectedMaterial = button.dataset.material;
  if (!visibleItems.some((item) => materialKey(item) === selectedMaterial)) {
    $('search').value = '';
    formatFilter = 'all';
    renderDetails();
  }
  if (!renderMaterial()) return;
  returnMaterial = selectedMaterial;
  returnTrigger = button;
  materialDialog.showModal();
  renderMaterial();
}

/* ───────── Render & load ───────── */
function render() {
  renderStatus();
  renderNav();
  for (const button of document.querySelectorAll('[data-range]')) button.setAttribute('aria-pressed', String(Number(button.dataset.range) === range));
  if (view === 'overview') showOverview();
  else renderDetails();
}

async function load() {
  try {
    const response = await fetch(dataUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error('Dashboard unavailable');
    live = await response.json();
    loadError = false;
    readRoute();
  } catch {
    loadError = true;
  } finally {
    loading = false;
    render();
  }
}

$('refresh').addEventListener('click', async () => {
  if (published) return;
  refreshPending = true;
  refreshMessage = '';
  renderStatus();
  try {
    const response = await fetch('/refresh', { method: 'POST', headers: { 'x-dashboard-refresh': '1' } });
    if (!response.ok) throw new Error('Refresh unavailable');
    const statuses = Object.values(await response.json());
    if (statuses.every((value) => value === 'recent')) refreshMessage = 'Источники только что проверены. Повторить сбор можно через 90 секунд.';
  } catch { refreshMessage = 'Не удалось запустить обновление.'; }
  refreshPending = false;
  await load();
});

$('range').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-range]');
  if (!button) return;
  range = Number(button.dataset.range);
  render();
});
for (const button of document.querySelectorAll('[data-series]')) button.addEventListener('click', () => {
  series = button.dataset.series;
  showOverview();
});
$('search').addEventListener('input', renderTable);
$('filters').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-filter]');
  if (!button) return;
  formatFilter = button.dataset.filter;
  renderDetails();
  $('filters').querySelector(`[data-filter="${CSS.escape(formatFilter)}"]`)?.focus();
});
document.querySelector('#publications thead').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-sort]');
  if (!button) return;
  if (sort === button.dataset.sort) direction *= -1;
  else { sort = button.dataset.sort; direction = -1; }
  renderTable();
});
for (const id of ['rows', 'channel-breakdown', 'coverage', 'top-materials']) $(id).addEventListener('click', openMaterial);
$('material-previous').addEventListener('click', () => moveMaterial(-1));
$('material-next').addEventListener('click', () => moveMaterial(1));
$('material-close').addEventListener('click', () => materialDialog.close());
materialDialog.addEventListener('click', (event) => { if (event.target === materialDialog) materialDialog.close(); });
materialDialog.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  moveMaterial(event.key === 'ArrowLeft' ? -1 : 1);
});
materialDialog.addEventListener('close', () => {
  if (returnTrigger?.isConnected) returnTrigger.focus({ preventScroll: true });
  else if (returnMaterial) focusMaterial(returnMaterial);
  selectedMaterial = null;
  returnMaterial = null;
  returnTrigger = null;
});

function navigate() {
  const previous = view;
  const previousSource = sourceFilter;
  const page = readRoute();
  if (materialDialog.open) materialDialog.close();
  render();
  if (page === 'publications') $('publications').scrollIntoView();
  else if (previous !== view || previousSource !== sourceFilter) window.scrollTo({ top: 0, behavior: 'instant' });
}

window.addEventListener('hashchange', navigate);
new ResizeObserver(() => showOverview()).observe($('chart'));
new ResizeObserver(() => {
  if (view === 'details' && channelModel) drawChannelCharts($('channel-charts'), channelModel);
}).observe($('channel-charts'));
navigate();
void load();
setInterval(() => { if (!document.hidden && !refreshPending) void load(); }, published ? 60_000 : 6000);
