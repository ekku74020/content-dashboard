const youtube = 'https://www.youtube.com';
const instagram = 'https://www.instagram.com';
export const youtubeHandle = 'BeyondTheBusinessSchool';
export const instagramHandle = 'dmitry.linkov';
const appleShowId = '1795190528';
const spotifyShowId = '78WFQtwkEClrB0qgsssOnm';
const appleShow = `https://podcasts.apple.com/us/podcast/beyond-the-business-school/id${appleShowId}`;
const spotifyShow = `https://open.spotify.com/show/${spotifyShowId}`;
const podcastName = 'Beyond the Business School';
const videoId = /^[\w-]{11}$/;
const mediaId = /^[\w-]{5,32}$/;
const NUMBER = '[0-9][0-9,.\\s\\u00a0\\u202f]*[KMB]?';
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—' };

function htmlText(value) {
  return String(value ?? '').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original, entity) => {
    if (entity[0] !== '#') return entities[entity.toLowerCase()] ?? original;
    const hex = entity[1].toLowerCase() === 'x';
    const character = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return character <= 0x10ffff ? String.fromCodePoint(character) : original;
  });
}

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, key, double, single, bare]) => [key.toLowerCase(), htmlText(double ?? single ?? bare)]));
}

function metadata(html) {
  const entries = {};
  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(tag[0]);
    const key = attrs.property ?? attrs.name ?? attrs.itemprop;
    if (key && attrs.content) entries[key] ??= attrs.content;
  }
  return entries;
}

function counter(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const match = String(value).trim().match(/^([0-9][0-9,.\s]*)([KMB])?$/i);
  if (!match) return null;
  const clean = match[1].replace(/[\s,]/g, '');
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[match[2]?.toUpperCase()] ?? 1;
  const number = Number(clean) * scale;
  return Number.isFinite(number) && number <= Number.MAX_SAFE_INTEGER ? Math.round(number) : null;
}

function labeledCount(value, unit) {
  const label = String(value ?? '');
  const match = label.match(new RegExp(`(?:^|[^\\d])(${NUMBER})\\s*${unit}\\b`, 'i'));
  if (match) return counter(match[1]);
  return new RegExp(`^no ${unit}(?: yet)?[.!]?$`, 'i').test(label.trim()) ? 0 : null;
}

function renderText(value) {
  if (typeof value === 'string') return value;
  return value?.simpleText ?? value?.content ?? value?.runs?.map(({ text }) => text).join('') ?? '';
}

function title(value, fallback) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 180) || fallback;
}

function isoDate(value) {
  const estimate = typeof value === 'number' ? value * 1000 : Date.parse(value);
  return Number.isFinite(estimate) && estimate >= 0 && estimate < 8.64e15 ? new Date(estimate).toISOString() : null;
}

function collect(root, key) {
  const hits = [];
  const todo = [root];
  while (todo.length) {
    const object = todo.pop();
    if (!object || typeof object !== 'object') continue;
    for (const [field, value] of Object.entries(object)) {
      if (field === key) hits.push(value);
      else if (value && typeof value === 'object') todo.push(value);
    }
  }
  return hits.reverse();
}

function youtubeJson(html, name) {
  const regex = new RegExp(`(?:var\\s+${name}|window\\["${name}"\\])\\s*=\\s*(\\{[\\s\\S]*?\\});?\\s*<\\/script>`, 'i');
  const match = html.match(regex);
  if (!match) return null;
  try { return JSON.parse(match[1]); }
  catch { return null; }
}

function igContexts(html) {
  const contexts = [];
  for (const [, value] of html.matchAll(/"contextJSON"\s*:\s*("(?:\\[\s\S]|[^"\\])*")/g)) {
    try { contexts.push(JSON.parse(JSON.parse(value))); }
    catch { /* Other embedded widgets may use a different format. */ }
  }
  return contexts;
}

function instagramPageData(html, key) {
  const results = [];
  for (const [, body] of html.matchAll(/<script\b(?=[^>]*\btype="application\/json")[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!body.includes(`"${key}"`)) continue;
    try { results.push(...collect(JSON.parse(body), key)); }
    catch { /* Skip a malformed or incomplete script block. */ }
  }
  return results;
}

function publicPage(label) {
  return new Error(`${label}: публичная страница не отдала ожидаемые данные.`);
}

async function getPage(address) {
  const request = new URL(address);
  const response = await fetch(request, { signal: AbortSignal.timeout(14_000), headers: {
    accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.8', 'user-agent': 'ContentDashboard/1.0'
  } });
  if (!response.ok) throw new Error(`Публичная страница ${request.hostname} ответила HTTP ${response.status}.`);
  if (new URL(response.url).origin !== request.origin) {
    await response.body?.cancel();
    throw publicPage(request.hostname);
  }
  return response.text();
}

function parsePageScript(html, id, encoded = false) {
  for (const [, tag, content] of html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)) {
    if (attributes(tag).id !== id) continue;
    const raw = content.trim();
    try { return JSON.parse(encoded && !raw.startsWith('{') ? Buffer.from(raw, 'base64').toString('utf8') : raw); }
    catch { return null; }
  }
  return null;
}

function publicRating(value, count) {
  const parsed = Number(value);
  return count !== 0 && Number.isFinite(parsed) && parsed >= 1 && parsed <= 5 ? parsed : null;
}

function isoDuration(value) {
  const match = typeof value === 'string' && value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/);
  if (!match || !match.slice(1).some(Boolean)) return null;
  const [hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return counter(hours * 3600 + minutes * 60 + seconds);
}

export async function collectApplePodcasts() {
  const html = await getPage(appleShow);
  const series = parsePageScript(html, 'schema:show');
  if (series?.name !== podcastName || !Array.isArray(series.workExample)) throw publicPage('Apple Podcasts');
  const serverData = parsePageScript(html, 'serialized-server-data');
  const ratings = collect(serverData, 'ratings').find((entry) => String(entry?.productId) === appleShowId);
  const ratingCount = counter(ratings?.totalNumberOfRatings ?? series.aggregateRating?.ratingCount);
  const reviewCount = counter(ratings?.totalNumberOfReviews ?? series.aggregateRating?.reviewCount);
  const rating = publicRating(ratings?.ratingAverage ?? series.aggregateRating?.ratingValue, ratingCount);
  const items = [];
  for (const episode of series.workExample) {
    const url = URL.parse(episode?.url);
    const id = url?.searchParams.get('i');
    if (url?.origin !== 'https://podcasts.apple.com' || !url.pathname.endsWith(`/id${appleShowId}`) || !/^\d+$/.test(id ?? '') || !episode.name) continue;
    items.push({ id, kind: 'apple', title: title(episode.name, 'Выпуск Apple Podcasts'), url: url.href,
      date: isoDate(episode.datePublished ?? episode.uploadDate), duration: isoDuration(episode.duration), views: null, likes: null, comments: null });
  }
  if (!items.length && series.workExample.length) throw publicPage('Выпуски Apple Podcasts');
  return { followers: null, items, profileTotal: items.length, rating, ratingCount, reviewCount, warning: null };
}

export async function collectSpotifyPodcasts() {
  const html = await getPage(spotifyShow);
  const state = parsePageScript(html, 'initialState', true);
  const show = state?.entities?.items?.[`spotify:show:${spotifyShowId}`];
  if (show?.name !== podcastName || !Array.isArray(show.pages?.items)) throw publicPage('Spotify Podcasts');
  const summary = show.rating?.averageRating;
  const ratingCount = summary?.showAverage ? counter(summary.totalRatings) : null;
  const rating = summary?.showAverage ? publicRating(summary.average, ratingCount) : null;
  const profileTotal = counter(show.pages.totalCount);
  const items = [];
  for (const row of show.pages.items) {
    const episode = row?.entity?.data;
    if (!/^[\da-zA-Z]{22}$/.test(episode?.id ?? '') || !episode.name || episode.uri !== `spotify:episode:${episode.id}`) continue;
    const seconds = typeof episode.duration?.totalMilliseconds === 'number' ? episode.duration.totalMilliseconds / 1000 : null;
    items.push({ id: episode.id, kind: 'spotify', title: title(episode.name, 'Выпуск Spotify'), url: `https://open.spotify.com/episode/${episode.id}`,
      date: isoDate(episode.releaseDate?.isoString), duration: counter(seconds), views: null, likes: null, comments: null });
  }
  if (!items.length && (profileTotal > 0 || show.pages.items.length)) throw publicPage('Выпуски Spotify');
  const warning = profileTotal !== null && items.length < profileTotal ? `Публичная страница показала ${items.length} из ${profileTotal} выпусков.` : null;
  return { followers: null, items, profileTotal, rating, ratingCount, reviewCount: null, warning };
}

async function batches(items, visit) {
  const results = [];
  for (let index = 0; index < items.length; index += 3) {
    results.push(...await Promise.all(items.slice(index, index + 3).map(visit)));
  }
  return results;
}

export function youtubeTab(html, tab) {
  const data = youtubeJson(html, 'ytInitialData');
  const selected = collect(data?.contents, 'tabRenderer').find((entry) => entry.selected);
  const channel = data?.metadata?.channelMetadataRenderer;
  if (!selected || !channel?.externalId || !channel.ownerUrls?.some((owner) =>
    owner.toLowerCase().replace(/^http:/, 'https:').replace(/\/$/, '') === `${youtube}/@${youtubeHandle}`.toLowerCase())) {
    throw publicPage('YouTube');
  }
  const header = collect(data.header, 'metadataParts').flat();
  const followers = header.map((part) => labeledCount(part.accessibilityLabel ?? renderText(part.text), 'subscribers?'))
    .find((number) => number !== null) ?? labeledCount(renderText(collect(data.header, 'subscriberCountText')[0]), 'subscribers?');
  if (selected.title.toLowerCase() !== tab) throw publicPage(`YouTube ${tab}`);
  const items = [];
  if (tab === 'shorts') {
    for (const view of collect(selected.content, 'shortsLockupViewModel')) {
      const command = view.onTap?.innertubeCommand;
      const id = command?.reelWatchEndpoint?.videoId ?? command?.commandMetadata?.webCommandMetadata?.url?.match(/^\/shorts\/([\w-]{11})(?:\?|$)/)?.[1];
      if (!videoId.test(id ?? '')) continue;
      items.push({ id, kind: 'short', title: title(renderText(view.overlayMetadata?.primaryText) || view.accessibilityText?.replace(/, [^,]* views.*$/i, ''), 'YouTube Short'),
        views: labeledCount(renderText(view.overlayMetadata?.secondaryText) || view.accessibilityText, 'views?') });
    }
    for (const node of collect(selected.content, 'reelItemRenderer')) {
      if (videoId.test(node.videoId ?? '')) items.push({ id: node.videoId, kind: 'short', title: title(renderText(node.headline), 'YouTube Short'), views: labeledCount(renderText(node.viewCountText), 'views?') });
    }
  } else {
    for (const node of collect(selected.content, 'videoRenderer')) {
      if (videoId.test(node.videoId ?? '')) items.push({ id: node.videoId, kind: 'video', title: title(renderText(node.title), 'Видео YouTube'), views: labeledCount(renderText(node.viewCountText), 'views?') });
    }
    for (const node of collect(selected.content, 'lockupViewModel')) {
      if (node.contentType !== 'LOCKUP_CONTENT_TYPE_VIDEO' || !videoId.test(node.contentId ?? '')) continue;
      const info = node.metadata?.lockupMetadataViewModel;
      const views = collect(info, 'metadataParts').flat().map((part) => labeledCount(part.accessibilityLabel ?? renderText(part.text), 'views?')).find((number) => number !== null) ?? null;
      items.push({ id: node.contentId, kind: 'video', title: title(renderText(info?.title), 'Видео YouTube'), views });
    }
  }
  const continuation = collect(selected.content, 'continuationItemRenderer').length > 0;
  return { channelId: channel.externalId, followers, items, continuation };
}

function youtubeItem(html, item, channelId) {
  const player = youtubeJson(html, 'ytInitialPlayerResponse');
  const initial = youtubeJson(html, 'ytInitialData');
  const details = player?.videoDetails;
  const micro = player?.microformat?.playerMicroformatRenderer;
  const meta = metadata(html);
  if (!details || details.videoId !== item.id || details.channelId !== channelId) return null;
  const primary = collect(initial?.contents?.twoColumnWatchNextResults?.results, 'videoPrimaryInfoRenderer')[0];
  const actionBar = initial?.overlay?.reelPlayerOverlayRenderer?.playerOverlay?.reelPlayerOverlayViewModel?.actionBar?.reelActionBarViewModel?.buttonViewModels;
  const actions = actionBar ?? primary?.videoActions;
  const likes = collect(actions, 'defaultButtonViewModel').map((entry) => entry.buttonViewModel)
    .find((button) => /(?:^|[._])like(?:[._]|$)/i.test(button?.accessibilityId ?? '') || button?.iconName === 'LIKE');
  const commentButton = actionBar?.find((entry) => entry.buttonViewModel?.iconName === 'SHORTS_COMMENT')?.buttonViewModel;
  const commentsPanel = collect(initial?.engagementPanels, 'engagementPanelTitleHeaderRenderer')
    .find((entry) => renderText(entry.title).toLowerCase() === 'comments');
  const commentsHeader = collect(initial?.contents?.twoColumnWatchNextResults?.results, 'commentsHeaderRenderer')[0];
  const explicitComments = renderText(commentsPanel?.contextualInfo) || renderText(commentsHeader?.countText);
  return {
    ...item, title: title(details.title, item.title), date: isoDate(micro?.publishDate ?? meta.datePublished),
    views: counter(details.viewCount) ?? counter(primary?.viewCount?.videoViewCountRenderer?.originalViewCount) ?? item.views,
    likes: counter(likes?.accessibilityText?.match(new RegExp(`along with (${NUMBER})\\s+(?:other )?people`, 'i'))?.[1]) ?? counter(likes?.title),
    comments: counter(commentButton?.title) ?? counter(explicitComments) ?? labeledCount(explicitComments, 'comments?')
  };
}

export async function collectYoutube(previous) {
  const base = `${youtube}/@${youtubeHandle}`;
  const tabs = ['shorts', 'videos'];
  const reports = await Promise.allSettled(tabs.map(async (tab) => {
    try { return youtubeTab(await getPage(`${base}/${tab}?hl=en`), tab); }
    catch { return youtubeTab(await getPage(`${base}/${tab}`), tab); }
  }));
  const pages = reports.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []);
  if (!pages.length) throw publicPage('YouTube');
  const channelId = pages[0].channelId;
  const followers = pages.find((page) => page.followers !== null)?.followers ?? null;
  const discovered = new Map(pages.flatMap((page) => page.channelId === channelId ? page.items : []).map((item) => [item.id, item]));
  const known = new Map((previous?.items ?? []).map((item) => [item.id, item]));
  const candidates = [...new Set([...discovered.keys(), ...known.keys()])].slice(0, 30);
  let unavailable = 0;
  const items = (await batches(candidates, async (id) => {
    const saved = known.get(id);
    const baseItem = discovered.get(id) ?? { id, kind: saved.kind, title: saved.title, views: null };
    const watch = `${youtube}/watch?v=${id}&hl=en`;
    const address = baseItem.kind === 'short' ? `${youtube}/shorts/${id}?hl=en` : watch;
    const redirect = baseItem.kind === 'short' ? `${youtube}/shorts/${id}` : `${youtube}/watch?v=${id}`;
    let item = await getPage(address).then((html) => youtubeItem(html, baseItem, channelId)).catch(() => null);
    if (address !== watch && item?.views == null) {
      const alternate = await getPage(watch).then((html) => youtubeItem(html, baseItem, channelId)).catch(() => null);
      if (alternate) item = { ...alternate, likes: item?.likes ?? alternate.likes, comments: item?.comments ?? alternate.comments };
    }
    if (item?.views != null) return { ...item, url: redirect };
    unavailable += 1;
    if (saved && !discovered.has(id)) {
      return { ...(item ?? saved), views: saved.views, url: redirect, stale: true };
    }
    return { ...baseItem, ...item, url: redirect, date: item?.date ?? saved?.date ?? null, likes: item?.likes ?? null, comments: item?.comments ?? null };
  })).filter(Boolean);
  const notes = [];
  if (reports.some((report) => report.status === 'rejected')) notes.push('Одна из вкладок канала временно недоступна.');
  if (pages.some((page) => page.continuation)) notes.push('Используем публикации из первой страницы вкладок и ранее найденные ссылки.');
  if (unavailable) notes.push(`Часть счётчиков недоступна для ${unavailable} материалов. При наличии показаны последние сохранённые значения.`);
  return { followers, items, warning: notes.join(' ') || null, profileTotal: null };
}

function instagramDescription(meta) {
  const description = meta['og:description'] ?? '';
  const header = description.match(/^(.*?) - ([\w.]+) on ([^:]+)(?::\s*(.*))?$/is);
  if (!header) return null;
  return { owner: header[2].toLowerCase(), date: isoDate(header[3]),
    likes: labeledCount(header[1], 'likes?'), comments: labeledCount(header[1], 'comments?'),
    caption: header[4]?.trim().replace(/^"|"\.?$/g, '') };
}

function instagramMedia(context) {
  return (context?.graphql_media ?? []).flatMap((entry) => {
    const media = entry.shortcode_media;
    if (!mediaId.test(media?.shortcode ?? '') || media.owner?.username?.toLowerCase() !== instagramHandle) return [];
    return [{ id: media.shortcode, kind: media.is_video ? 'igvideo' : 'post',
      title: title(media.edge_media_to_caption?.edges?.[0]?.node?.text, 'Публикация Instagram'),
      date: isoDate(media.taken_at_timestamp), likes: media.like_and_view_counts_disabled ? null : counter(media.edge_liked_by?.count),
      views: null, comments: null }];
  });
}

function instagramLinks(html, preferReels) {
  const found = [];
  for (const tag of html.matchAll(/<a\b[^>]*>/gi)) {
    const href = attributes(tag[0]).href ?? '';
    const match = href.match(/^(?:https:\/\/(?:www\.)?instagram\.com)?\/(?:(?<owner>[\w.]+)\/)?(?<format>reels?|p)\/(?<id>[\w-]{5,32})\/?(?:[?#].*)?$/i);
    if (!match) continue;
    const { owner, format, id } = match.groups;
    if (owner && owner.toLowerCase() !== instagramHandle) continue;
    found.push({ id, kind: format.toLowerCase() !== 'p' || preferReels ? 'igvideo' : 'post', viaLink: true });
  }
  return found;
}

function instagramTimeline(profile) {
  return (profile?.polaris_ordered_timeline_connection?.edges ?? []).flatMap(({ node }) => {
    if (!mediaId.test(node?.code ?? '') || node.user?.username?.toLowerCase() !== instagramHandle) return [];
    return [{ id: node.code, kind: node.product_type === 'clips' ? 'reel' : 'post', verified: true,
      ...(node.caption?.text?.trim() ? { title: title(node.caption.text) } : {}) }];
  });
}

async function instagramItem(base, previous) {
  const hint = base.kind === 'igvideo' || base.kind === 'reel' ? 'reel' : 'p';
  const stem = `${instagram}/${hint}/${base.id}/`;
  const publicUrl = `${instagram}/${instagramHandle}/${hint}/${base.id}/`;
  const pages = await Promise.allSettled([getPage(publicUrl), getPage(`${stem}embed/captioned/`)]);
  const publicHtml = pages[0].status === 'fulfilled' ? pages[0].value : '';
  const publicInfo = instagramDescription(metadata(publicHtml));
  const detail = instagramPageData(publicHtml, 'xig_polaris_media').map((entry) => entry?.if_not_gated_logged_out)
    .find((entry) => entry?.code === base.id);
  const media = pages[1].status === 'fulfilled' ? igContexts(pages[1].value).flatMap((pack) => collect(pack.gql_data, 'shortcode_media'))
    .find((entry) => entry.shortcode === base.id && entry.owner?.username?.toLowerCase() === instagramHandle) : null;
  if ((publicInfo && publicInfo.owner !== instagramHandle) || (detail && detail.user?.username?.toLowerCase() !== instagramHandle)) return null;
  if (!detail && !media && !publicInfo && !base.verified && (base.viaLink || base.fromPrevious)) return null;
  const product = detail?.product_type ?? media?.product_type;
  const kind = product === 'clips' ? 'reel' : product ? 'post' : base.verified ? base.kind : previous?.kind ?? base.kind;
  const caption = detail?.caption?.text ?? publicInfo?.caption ?? media?.edge_media_to_caption?.edges?.[0]?.node?.text;
  const hidden = (detail?.like_and_view_counts_disabled ?? media?.like_and_view_counts_disabled) === true;
  return { id: base.id, kind, url: `${instagram}/${kind === 'reel' || kind === 'igvideo' ? 'reel' : 'p'}/${base.id}/`,
    title: title(caption, base.title ?? (kind === 'reel' ? 'Instagram Reel' : 'Публикация Instagram')),
    date: isoDate(detail?.taken_at) ?? base.date ?? isoDate(media?.taken_at_timestamp) ?? previous?.date ?? publicInfo?.date ?? null,
    views: hidden ? null : counter(detail?.view_count ?? detail?.play_count ?? media?.video_view_count ?? media?.video_play_count ?? media?.play_count),
    likes: hidden ? null : counter(detail?.like_count) ?? publicInfo?.likes ?? counter(media?.edge_liked_by?.count) ?? base.likes ?? null,
    comments: counter(detail?.comment_count) ?? publicInfo?.comments ?? null };
}

export async function collectInstagram(previous) {
  const base = `${instagram}/${instagramHandle}/`;
  const results = await Promise.allSettled([getPage(`${base}embed/`), getPage(base), getPage(`${base}reels/`)]);
  const html = results.map((entry) => entry.status === 'fulfilled' ? entry.value : '');
  const context = igContexts(html[0]).map((entry) => entry.context).find((entry) => entry?.username?.toLowerCase() === instagramHandle);
  const profile = metadata(html[1]);
  const tags = profile['og:title']?.toLowerCase().includes(`@${instagramHandle}`) ? profile['og:description'] : null;
  const followers = counter(context?.followers_count) ?? labeledCount(tags, 'followers?');
  const profileTotal = counter(context?.posts_count) ?? labeledCount(tags, 'posts?');
  if (!context && followers === null) throw publicPage('Instagram');
  const candidates = new Map();
  function mergeProfile(document, preferReels) {
    const user = instagramPageData(document, 'xig_user_by_username').find((entry) => entry?.username?.toLowerCase() === instagramHandle);
    for (const item of [...instagramLinks(document, preferReels), ...instagramTimeline(user)]) {
      const current = candidates.get(item.id);
      if (current?.verified && !item.verified) continue;
      candidates.set(item.id, { ...current, ...item });
    }
  }
  for (const item of instagramMedia(context)) candidates.set(item.id, { ...item, verified: true });
  mergeProfile(html[1], false);
  mergeProfile(html[2], true);
  if (profileTotal !== null && candidates.size < profileTotal) {
    const alternative = await getPage(`${base}?hl=en`).catch(() => '');
    mergeProfile(alternative, false);
  }
  const known = new Map((previous?.items ?? []).map((item) => [item.id, item]));
  for (const [id, item] of known) if (!candidates.has(id)) candidates.set(id, { id, date: item.date, kind: item.kind, title: item.title, fromPrevious: true });
  const items = (await batches([...candidates.values()].slice(0, 30), (item) => instagramItem(item, known.get(item.id)))).filter(Boolean);
  const notes = [];
  if (profileTotal !== null && items.length < profileTotal) notes.push(`Публичные страницы раскрыли ${items.length} из ${profileTotal} публикаций.`);
  else if (!context) notes.push('Встроенная страница профиля не раскрыла список материалов.');
  if (items.some((item) => item.views === null)) notes.push('Для части материалов Instagram не показывает просмотры.');
  return { followers, items, warning: notes.join(' ') || null, profileTotal };
}
