import { DAY, overviewMetrics } from './analytics.mjs';

const number = new Intl.NumberFormat('ru-RU');
const signed = new Intl.NumberFormat('ru-RU', { signDisplay: 'exceptZero' });
const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const axisDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const tipDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
const seriesNames = { views: 'Просмотры по дням', followers: 'Подписчики' };
const channelCharts = [
  { key: 'daily', metric: 'views', title: 'Просмотры по дням', description: 'Прирост между соседними дневными снимками', unit: 'просмотров за день' },
  { key: 'views', metric: 'views', title: 'Просмотры накопительно', description: 'Сумма по одним и тем же материалам', unit: 'просмотров' },
  { key: 'followers', metric: 'followers', title: 'Подписчики', description: 'Публичный счётчик аккаунта', unit: 'подписчиков' },
  { key: 'likes', metric: 'likes', title: 'Лайки', description: 'Сумма по материалам с доступным счётчиком', unit: 'лайков' },
  { key: 'comments', metric: 'comments', title: 'Комментарии', description: 'Сумма по материалам с доступным счётчиком', unit: 'комментариев' },
  { key: 'episodes', metric: 'episodes', title: 'Выпуски', description: 'Количество выпусков в каталоге', unit: 'выпусков' },
  { key: 'ratings', metric: 'ratings', title: 'Оценки подкаста', description: 'Количество публичных оценок', unit: 'оценок' },
  { key: 'reviews', metric: 'reviews', title: 'Отзывы о подкасте', description: 'Количество публичных отзывов', unit: 'отзывов' }
];

export function amount(value) {
  return Number.isFinite(value) ? number.format(value) : '—';
}

export function deltaBadge(delta, suffix = '') {
  if (!Number.isFinite(delta)) return '';
  const tone = delta > 0 ? 'up' : delta < 0 ? 'down' : '';
  const text = delta === 0 ? '0' : number.format(Math.abs(delta));
  return `<span class="delta ${tone}">${text}${suffix}</span>`;
}

function compareLabel(metric) {
  if (metric.delta === null) return '<span>История собирается</span>';
  const range = `${axisDate.format(Date.parse(metric.first))} – ${axisDate.format(Date.parse(metric.latest))}`;
  return `${deltaBadge(metric.delta)}<span>${range}</span>`;
}

function kpi(label, value, row, detail, primary = false) {
  return `<article class="kpi${primary ? ' kpi-primary' : ''}">
    <h2 class="kpi-label">${label}</h2><p class="kpi-value">${value}</p>
    <div class="kpi-row">${row}</div>${detail ? `<p class="kpi-detail">${detail}</p>` : ''}
  </article>`;
}

function renderCards(node, model, sourceCount, extra) {
  const { followers, views, pace } = model;
  const followersCoverage = `${followers.sourceCount} из ${sourceCount} площадок`;
  const viewsCoverage = `${amount(views.countedItems)} из ${amount(views.allItems)} материалов · ${views.sourceCount} из ${sourceCount} площадок`;
  const paceRow = pace
    ? `${deltaBadge(pace.delta)}<span>к предыдущему дню</span>`
    : '<span>Сравнение двух завершённых дней</span>';
  const paceDetail = pace ? `Завершённый день · ${axisDate.format(Date.parse(pace.day))}` : 'Появится с накоплением истории';
  const latestDay = model.daily.filter(({ day }) => day < model.today).at(-1);
  node.innerHTML = [
    kpi('Просмотры', amount(views.total), compareLabel(views), viewsCoverage, true),
    kpi('Подписчики', amount(followers.total), compareLabel(followers), followersCoverage),
    kpi('Просмотров за день', latestDay ? amount(latestDay.value) : '—', paceRow, paceDetail),
    extra
  ].join('');
}

function axisStep(minimum, maximum) {
  const rough = Math.max(1, (maximum - minimum) / 4);
  const unit = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 5, 10].find((candidate) => candidate * unit >= rough) * unit;
}

function roundedBar(x, y0, y1, width, radius) {
  const top = Math.min(y0, y1);
  const bottom = Math.max(y0, y1);
  const height = bottom - top;
  const r = Math.min(radius, width / 2, height);
  if (y1 <= y0) {
    return `M${x} ${bottom}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + width - r}Q${x + width} ${top} ${x + width} ${top + r}V${bottom}Z`;
  }
  return `M${x} ${top}V${bottom - r}Q${x} ${bottom} ${x + r} ${bottom}H${x + width - r}Q${x + width} ${bottom} ${x + width} ${bottom - r}V${top}Z`;
}

function renderGraph(node, model, { data, title, barChart, empty, unit = '' }) {
  const width = Math.max(node.clientWidth, 240);
  const height = Math.max(node.clientHeight, 120);
  const key = JSON.stringify([width, height, model.start, model.end, model.today, data, title, barChart, empty, unit]);
  if (node.__renderKey === key && node.querySelector('svg')) return;
  node.__renderKey = key;
  const left = 44;
  const right = width - 6;
  const top = 10;
  const bottom = height - 26;
  const values = data.map(({ value }) => value);
  const base = values.length ? Math.min(...values, ...(barChart ? [0] : [])) : 0;
  const ceiling = values.length ? Math.max(...values, ...(barChart ? [0] : [])) : 4;
  const padding = barChart ? 0 : Math.max(2, Math.ceil((ceiling - base) * .1));
  const step = axisStep(base - padding, ceiling + padding);
  const low = Math.floor((base - padding) / step) * step;
  const min = barChart ? low : Math.max(0, low);
  const max = Math.max(min + step, Math.ceil((ceiling + padding) / step) * step);
  const span = Math.max(DAY, model.end - model.start);
  const x = (time) => left + (time - model.start) / span * (right - left);
  const y = (value) => bottom - (value - min) / (max - min) * (bottom - top);
  const annotations = [];
  for (let value = min; value <= max; value += step) {
    const cls = barChart && value === 0 ? 'chart-zero' : 'chart-grid';
    annotations.push(`<path class="${cls}" d="M${left} ${y(value)}H${right}"/>`);
    if (values.length) annotations.push(`<text class="chart-tick" x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${compact.format(value)}</text>`);
  }
  if (!barChart || min > 0) annotations.push(`<path class="chart-zero" d="M${left} ${bottom}H${right}"/>`);
  const tickPositions = width < 430 ? [0, .5, 1] : [0, .25, .5, .75, 1];
  for (const fraction of tickPositions) {
    const time = model.start + Math.round(fraction * span / DAY) * DAY;
    const anchor = fraction === 0 ? 'start' : fraction === 1 ? 'end' : 'middle';
    annotations.push(`<text class="chart-tick" x="${x(time)}" y="${bottom + 18}" text-anchor="${anchor}">${axisDate.format(time)}</text>`);
  }
  const points = data.map(({ day, value }) => ({ day, value, cx: x(Date.parse(day)), cy: y(value) }));
  const spacing = (right - left) * DAY / span;
  const geometry = barChart ? bars(points, model, y(0), spacing) : line(points, bottom);
  node.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${title}">${annotations.join('')}${geometry}
    <line class="chart-cross" x1="0" x2="0" y1="${top}" y2="${bottom}" visibility="hidden"/>
    ${barChart ? '' : '<circle class="chart-focus" r="4.5" visibility="hidden"/>'}</svg>
    ${data.length ? '<div class="chart-tip" hidden><b></b><span></span></div>' : `<div class="chart-empty"><span>${empty}</span></div>`}`;
  attachHover(node, points, { barChart, unit, today: model.today, width });
}

function bars(points, model, zero, spacing) {
  const width = Math.max(3, Math.min(28, spacing * .62));
  return `<g class="chart-bars">${points.map(({ day, value, cy, cx }, index) => {
    const tone = value < 0 ? ' negative' : day === model.today ? ' current' : '';
    const y1 = value === 0 ? zero - 2 : cy;
    return `<path class="chart-bar${tone}" data-index="${index}" d="${roundedBar(cx - width / 2, zero, y1, width, 4)}"><title>${axisDate.format(Date.parse(day))} · ${signed.format(value)}</title></path>`;
  }).join('')}</g>`;
}

function line(points, bottom) {
  if (!points.length) return '';
  const segments = [];
  let current = [];
  points.forEach((point, index) => {
    const connected = index > 0 && Date.parse(point.day) - Date.parse(points[index - 1].day) === DAY;
    if (!connected && current.length) { segments.push(current); current = []; }
    current.push(point);
  });
  segments.push(current);
  const path = segments.map((segment) => segment.map(({ cx, cy }, index) => `${index ? 'L' : 'M'}${cx} ${cy}`).join('')).join('');
  const area = segments.filter((segment) => segment.length > 1).map((segment) =>
    `M${segment[0].cx} ${bottom}${segment.map(({ cx, cy }) => `L${cx} ${cy}`).join('')}L${segment.at(-1).cx} ${bottom}Z`).join('');
  const showDots = points.length <= 14;
  const dots = points.map(({ cx, cy, day, value }, index) => (showDots || index === points.length - 1)
    ? `<circle class="chart-point" cx="${cx}" cy="${cy}" r="${showDots ? 3 : 3.5}"><title>${axisDate.format(Date.parse(day))} · ${amount(value)}</title></circle>` : '').join('');
  return `${area ? `<path class="chart-area" d="${area}"/>` : ''}<path class="chart-line" d="${path}"/>${dots}`;
}

function attachHover(node, points, { barChart, unit, today, width }) {
  const svg = node.querySelector('svg');
  const cross = svg.querySelector('.chart-cross');
  const focus = svg.querySelector('.chart-focus');
  const group = svg.querySelector('.chart-bars');
  const tip = node.querySelector('.chart-tip');
  if (!points.length || !tip) {
    node.onpointermove = node.onpointerleave = node.onkeydown = null;
    node.removeAttribute('tabindex');
    return;
  }
  let active = -1;
  const show = (index) => {
    active = index;
    const point = points[index];
    cross.setAttribute('x1', point.cx);
    cross.setAttribute('x2', point.cx);
    cross.setAttribute('visibility', 'visible');
    if (focus) {
      focus.setAttribute('cx', point.cx);
      focus.setAttribute('cy', point.cy);
      focus.setAttribute('visibility', 'visible');
    }
    if (group) {
      group.classList.add('hovering');
      for (const bar of group.children) bar.classList.toggle('active', Number(bar.dataset.index) === index);
    }
    const scale = node.clientWidth / width || 1;
    tip.hidden = false;
    tip.querySelector('b').textContent = barChart ? signed.format(point.value) : amount(point.value);
    const suffix = point.day === today ? ' · день ещё идёт' : '';
    tip.querySelector('span').textContent = `${unit ? `${unit} · ` : ''}${tipDate.format(Date.parse(point.day))}${suffix}`;
    const tipWidth = tip.offsetWidth;
    const px = point.cx * scale;
    const leftPos = Math.min(Math.max(0, px - tipWidth / 2), node.clientWidth - tipWidth);
    const topPos = Math.max(0, point.cy * (node.clientHeight / svg.viewBox.baseVal.height || 1) - tip.offsetHeight - 14);
    tip.style.transform = `translate(${Math.round(leftPos)}px, ${Math.round(topPos)}px)`;
  };
  const hide = () => {
    active = -1;
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    focus?.setAttribute('visibility', 'hidden');
    group?.classList.remove('hovering');
  };
  const nearest = (clientX) => {
    const box = svg.getBoundingClientRect();
    const position = (clientX - box.left) / (box.width || 1) * width;
    let best = 0;
    points.forEach((point, index) => { if (Math.abs(point.cx - position) < Math.abs(points[best].cx - position)) best = index; });
    return best;
  };
  node.tabIndex = 0;
  node.onpointermove = (event) => show(nearest(event.clientX));
  node.onpointerleave = hide;
  node.onblur = hide;
  node.onkeydown = (event) => {
    if (event.key === 'Escape') return hide();
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    show(active < 0 ? (step > 0 ? 0 : points.length - 1) : Math.min(points.length - 1, Math.max(0, active + step)));
  };
}

export function renderOverview(sources, accounts, days, series, extraTile = '') {
  const model = overviewMetrics(sources, accounts, days);
  const chart = document.getElementById('chart');
  const [title, description, caption] = ['growth-title', 'growth-description', 'chart-caption'].map((id) => document.getElementById(id));
  renderCards(document.getElementById('metrics'), model, Object.keys(sources).length, extraTile);
  title.textContent = seriesNames[series];
  description.textContent = series === 'views'
    ? 'Сколько просмотров набрали материалы за каждый день'
    : 'Сумма подписчиков на площадках, где счётчик публичный';
  caption.textContent = series === 'views'
    ? model.daily.length ? `Сопоставимых материалов · ${amount(model.views.comparedItems)}. Светлый столбец — текущий день, он ещё не завершён. Время московское.` : 'История строится по дневным снимкам, время московское.'
    : model.followers.points.length === 1 ? 'Сохранён первый снимок. Для сравнения нужны данные за следующий день.' : 'Дневные снимки, время московское.';
  for (const button of document.querySelectorAll('[data-series]')) button.setAttribute('aria-pressed', String(button.dataset.series === series));
  const barChart = series === 'views';
  const data = barChart ? model.daily : model.followers.points;
  const empty = barChart ? 'График появится после двух сопоставимых дневных снимков.' : 'Ожидаем первый снимок подписчиков.';
  renderGraph(chart, model, { data, title: seriesNames[series], barChart, empty, unit: barChart ? 'просмотров за день' : 'подписчиков' });
  return model;
}

export function sparkline(points) {
  if (points.length < 2) return '';
  const values = points.map(({ value }) => value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (index) => 2 + index / (points.length - 1) * 116;
  const y = (value) => max === min ? 15 : 27 - (value - min) / (max - min) * 24;
  const path = points.map(({ value }, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join('');
  const last = points.at(-1);
  return `<svg viewBox="0 0 120 30" preserveAspectRatio="none" aria-hidden="true"><path class="spark" d="${path}" vector-effect="non-scaling-stroke"/><circle class="spark-end" cx="${x(points.length - 1)}" cy="${y(last.value)}" r="2"/></svg>`;
}

export function renderChannelCharts(node, model) {
  const charts = channelCharts.filter(({ metric }) => model.metrics[metric]);
  node.innerHTML = charts.map(({ key, metric, title, description }) => {
    const record = model.metrics[metric];
    const daily = key === 'daily';
    const dailyTotal = model.daily.reduce((sum, point) => sum + point.value, 0);
    const value = daily ? model.daily.length ? signed.format(dailyTotal) : '—' : amount(record.points.at(-1)?.value ?? record.total);
    const delta = daily
      ? `<span class="muted">${model.daily.length ? `за ${amount(model.daily.length)} дн. со сравнением` : 'Нет сравнимых дней'}</span>`
      : `<span class="kpi-row">${compareLabel(record)}</span>`;
    const note = record.points.length === 1 ? `Первый снимок · ${axisDate.format(Date.parse(record.points[0].day))}`
      : record.points.length ? `${record.points.length} дневных снимков` : 'Публичного счётчика пока нет';
    return `<article class="channel-chart-card${daily ? ' channel-chart-wide' : ''}">
      <header><h3>${title}</h3><p>${description}</p></header>
      <div class="channel-chart-summary"><strong>${value}</strong>${delta}</div>
      <div class="channel-chart growth-chart" data-channel-chart="${key}"></div><p class="channel-chart-note">${note}</p>
    </article>`;
  }).join('');
  drawChannelCharts(node, model);
}

export function drawChannelCharts(node, model) {
  for (const { key, metric, title, unit } of channelCharts) {
    const target = node.querySelector(`[data-channel-chart="${key}"]`);
    if (!target) continue;
    const daily = key === 'daily';
    const data = daily ? model.daily : model.metrics[metric].points;
    const empty = daily ? 'Начнём сравнение, когда будут снимки за два соседних дня.' : 'Нет снимков с этим показателем за выбранный период.';
    renderGraph(target, model, { data, title, barChart: daily, empty, unit });
  }
}

export function renderItemTrend(node, points) {
  if (points.length < 2) {
    node.innerHTML = '<p><strong>Динамика просмотров</strong><span>Появится после следующего сопоставимого снимка</span></p>';
    return;
  }
  const first = points[0];
  const latest = points.at(-1);
  const start = Date.parse(first.day);
  const end = Date.parse(latest.day);
  node.innerHTML = `<p><strong>${signed.format(latest.value - first.value)} просмотров</strong><span>${axisDate.format(start)} – ${axisDate.format(end)}</span></p>
    <div class="growth-chart"></div>`;
  const target = node.querySelector('.growth-chart');
  const draw = () => renderGraph(target, { start, end, today: null }, { data: points, title: 'История просмотров материала', barChart: false, empty: '', unit: 'просмотров' });
  draw();
  requestAnimationFrame(() => { if (target.isConnected) draw(); });
}
