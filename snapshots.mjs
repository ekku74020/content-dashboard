import { sources } from './sources.mjs';
import { DAY, RETENTION_DAYS, historyWithSnapshot } from './public/analytics.mjs';

function isFresh(state, now) {
  const timestamp = Date.parse(state?.at);
  return Number.isFinite(timestamp) && now - timestamp < RETENTION_DAYS * DAY;
}

export async function collectAccount(descriptor, state) {
  const previous = isFresh(state, Date.now()) ? state : {};
  const attemptAt = new Date().toISOString();
  try {
    const snapshot = await descriptor.collect(previous);
    const at = new Date().toISOString();
    snapshot.items.sort((left, right) => (right.date ?? '').localeCompare(left.date ?? ''));
    const next = { ...snapshot, at, attemptAt, history: historyWithSnapshot(previous, descriptor), error: null };
    next.history = historyWithSnapshot(next, descriptor);
    return next;
  } catch (error) {
    return { ...previous, attemptAt, error: error.message || 'Ошибка при чтении публичных страниц.' };
  }
}

export function readAccounts(states, active = new Map(), now = Date.now()) {
  return Object.fromEntries(Object.entries(sources).map(([id, descriptor]) => {
    const state = states[id] ?? {};
    const snapshot = isFresh(state, now) ? state : {};
    return [id, {
      running: active.has(id), at: snapshot.at ?? null, attemptAt: state.attemptAt ?? null,
      error: state.error ?? null, warning: snapshot.warning ?? null, followers: snapshot.followers ?? null,
      profileTotal: snapshot.profileTotal ?? null, rating: snapshot.rating ?? null,
      ratingCount: snapshot.ratingCount ?? null, reviewCount: snapshot.reviewCount ?? null,
      history: historyWithSnapshot(snapshot, descriptor, now), items: snapshot.items ?? []
    }];
  }));
}
