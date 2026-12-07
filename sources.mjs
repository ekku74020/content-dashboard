import { collectApplePodcasts, collectInstagram, collectSpotifyPodcasts, collectYoutube } from './parsers.mjs';

// Register new sources here. A collector returns account metrics and the shared item format.
export const sources = {
  youtube: {
    label: 'YouTube', account: '@BeyondTheBusinessSchool', url: 'https://www.youtube.com/@BeyondTheBusinessSchool', icon: 'youtube',
    metricNote: 'Здесь показана динамика публичных просмотров. Показы и уникальные зрители доступны в YouTube Studio.',
    metricHelp: 'https://support.google.com/youtube/answer/12220281',
    metrics: ['followers', 'views', 'likes', 'comments'], formats: { short: 'YouTube Shorts', video: 'Видео YouTube' }, collect: collectYoutube
  },
  instagram: {
    label: 'Instagram', account: '@dmitry.linkov', url: 'https://www.instagram.com/dmitry.linkov/', icon: 'instagram',
    metrics: ['followers', 'views', 'likes', 'comments'], formats: { reel: 'Instagram Reels', post: 'Пост Instagram', igvideo: 'Видео Instagram' }, collect: collectInstagram
  },
  apple: {
    label: 'Apple Podcasts', account: 'Beyond the Business School', url: 'https://podcasts.apple.com/us/podcast/beyond-the-business-school/id1795190528',
    icon: 'apple', metrics: ['ratings', 'reviews', 'duration'], ratingRegion: 'США', formats: { apple: 'Apple Podcasts' }, collect: collectApplePodcasts
  },
  spotify: {
    label: 'Spotify Podcasts', account: 'Beyond the Business School', url: 'https://open.spotify.com/show/78WFQtwkEClrB0qgsssOnm',
    icon: 'spotify', metrics: ['ratings', 'duration'], formats: { spotify: 'Spotify Podcasts' }, collect: collectSpotifyPodcasts
  }
};

export const publicSources = Object.fromEntries(Object.entries(sources).map(([id, { collect, ...descriptor }]) => [id, descriptor]));
