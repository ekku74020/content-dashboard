export const DAY = 86_400_000;
export const RETENTION_DAYS = 28;
const ITEM_METRICS = ['views', 'likes', 'comments'];
const ACCOUNT_METRICS = ['followers', 'episodes', 'ratings', 'reviews'];

export function moscowDay(value) {
  return new Date(new Date(value).getTime() + 10_800_000).toISOString().slice(0, 10);
}

function itemCounters(items, metric) {
  return Object.fromEntries(items.filter((item) => Number.isFinite(item[metric]) && item[metric] >= 0)
    .map((item) => [item.id, item[metric]]));
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

function supports(source, metric) {
  if (metric === 'episodes') return source.metrics.includes('duration');
  if (metric === 'reviews') return source.metrics.includes('reviews');
  return source.metrics.includes(metric);
}

function accountValue(account, metric) {
  switch (metric) {
    case 'episodes': return account?.at ? account.profileTotal ?? account.items?.length : null;
    case 'ratings': return account?.ratingCount;
    case 'reviews': return account?.reviewCount;
    default: return account?.[metric];
  }
}

export function historyWithSnapshot(snapshot, source, now = Date.now()) {
  const history = (snapshot.history ?? []).filter(({ at }) => now - Date.parse(at) < RETENTION_DAYS * DAY);
  if (!Number.isFinite(Date.parse(snapshot.at))) return history;
  const day = moscowDay(snapshot.at);
  const entry = { day, at: snapshot.at };
  for (const metric of ITEM_METRICS) {
    if (!supports(source, metric)) continue;
    const counts = itemCounters((snapshot.items ?? []).filter((item) => !item.stale), metric);
    if (Object.keys(counts).length) entry[metric] = counts;
  }
  for (const metric of ACCOUNT_METRICS) {
    if (!supports(source, metric)) continue;
    const value = accountValue(snapshot, metric);
    if (Number.isFinite(value)) entry[metric] = value;
  }
  if (Object.keys(entry).length === 2) return history;
  return [...history.filter((point) => point.day !== day), entry];
}

function scopeTotal(sources, accounts, metric) {
  const selected = [];
  const values = [];
  let countedItems = 0;
  let allItems = 0;
  for (const [id, source] of Object.entries(sources)) {
    if (!supports(source, metric)) continue;
    const account = accounts[id];
    if (!ITEM_METRICS.includes(metric)) {
      const value = accountValue(account, metric);
      if (!Number.isFinite(value)) continue;
      selected.push(id);
      values.push(value);
      continue;
    }
    const items = account?.items ?? [];
    allItems += items.length;
    const counts = Object.values(itemCounters(items, metric));
    if (!counts.length) continue;
    selected.push(id);
    values.push(sum(counts));
    countedItems += counts.length;
  }
  return { selected, total: values.length ? sum(values) : null, countedItems, allItems };
}

function comparableHistory(selected, accounts, metric, start, end) {
  if (!selected.length) return { points: [], comparedItems: 0 };
  const isItemMetric = ITEM_METRICS.includes(metric);
  const sourceDays = selected.map((source) => new Map((accounts[source]?.history ?? [])
    .filter((entry) => {
      const time = Date.parse(entry.day);
      return time >= start && time <= end && (isItemMetric ? Object.keys(entry[metric] ?? {}).length > 0 : Number.isFinite(entry[metric]));
    }).map((entry) => [entry.day, entry])));
  const dates = [...sourceDays[0].keys()].filter((day) => sourceDays.every((source) => source.has(day))).sort();
  if (!dates.length) return { points: [], comparedItems: 0 };
  if (!isItemMetric) {
    return { points: dates.map((day) => ({ day, value: sum(sourceDays.map((source) => source.get(day)[metric])) })), comparedItems: 0 };
  }
  const sharedItems = sourceDays.map((source) => Object.keys(source.get(dates.at(-1))[metric])
    .filter((id) => dates.every((day) => Number.isFinite(source.get(day)[metric][id]))));
  const comparedItems = sum(sharedItems.map((ids) => ids.length));
  if (sharedItems.some((ids) => ids.length === 0)) return { points: [], comparedItems: 0 };
  const points = dates.map((day) => ({ day, value: sum(sourceDays.map((source, index) =>
    sum(sharedItems[index].map((id) => source.get(day)[metric][id])))) }));
  return { points, comparedItems };
}

function metricSeries(sources, accounts, metric, start, end) {
  const { selected, ...total } = scopeTotal(sources, accounts, metric);
  const series = comparableHistory(selected, accounts, metric, start, end);
  const first = series.points[0];
  const latest = series.points.at(-1);
  const delta = series.points.length > 1 ? latest.value - first.value : null;
  return { ...total, ...series, delta, first: first?.day ?? null, latest: latest?.day ?? null, sourceCount: selected.length };
}

function dailyChanges(points) {
  const daily = [];
  for (let index = 1; index < points.length; index += 1) {
    const current = points[index];
    const previous = points[index - 1];
    if (Date.parse(current.day) - Date.parse(previous.day) !== DAY) continue;
    daily.push({ day: current.day, value: current.value - previous.value });
  }
  return daily;
}

function periodWindow(days, now) {
  const today = moscowDay(now);
  const end = Date.parse(today);
  return { today, end, start: end - days * DAY };
}

export function overviewMetrics(sources, accounts, days, now = Date.now()) {
  const window = periodWindow(days, now);
  const { today, start, end } = window;
  const followers = metricSeries(sources, accounts, 'followers', start, end);
  const views = metricSeries(sources, accounts, 'views', start, end);
  const daily = dailyChanges(views.points);
  const [previous, latest] = daily.filter(({ day }) => day < today).slice(-2);
  const pace = previous && latest && Date.parse(latest.day) - Date.parse(previous.day) === DAY && previous.value >= 0 && latest.value >= 0
    ? { delta: latest.value - previous.value, day: latest.day } : null;
  return { followers, views, ...window, daily, pace };
}

export function sourceTrends(id, source, account, days, now = Date.now()) {
  const window = periodWindow(days, now);
  const metrics = {};
  for (const metric of [...ITEM_METRICS, ...ACCOUNT_METRICS]) {
    if (supports(source, metric)) metrics[metric] = metricSeries({ [id]: source }, { [id]: account }, metric, window.start, window.end);
  }
  return { ...window, metrics, daily: dailyChanges(metrics.views?.points ?? []) };
}

export function itemViewHistory(account, id, days, now = Date.now()) {
  const end = Date.parse(moscowDay(now));
  const start = end - days * DAY;
  return (account.history ?? []).flatMap((entry) => {
    const time = Date.parse(entry.day);
    const value = entry.views?.[id];
    return time >= start && time <= end && Number.isFinite(value) ? [{ day: entry.day, value }] : [];
  }).sort((first, second) => first.day.localeCompare(second.day));
}
