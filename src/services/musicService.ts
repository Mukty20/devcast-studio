import type { MusicTrack } from '../types/studio';

interface ItunesSearchResult {
  results?: Array<{
    trackId?: number;
    trackName?: string;
    artistName?: string;
    artworkUrl100?: string;
    previewUrl?: string;
    primaryGenreName?: string;
  }>;
}

interface JamendoSearchResult {
  results?: Array<{
    id?: string;
    name?: string;
    artist_name?: string;
    album_image?: string;
    audio?: string;
    musicinfo?: {
      tags?: {
        genres?: string[];
      };
    };
  }>;
}

export async function searchTrendingMusic(
  query: string,
  jamendoClientId?: string,
): Promise<MusicTrack[]> {
  const cleanQuery = query.trim() || 'synthwave instrumental';
  const tracks: MusicTrack[] = [];

  if (jamendoClientId && jamendoClientId.trim().length > 0) {
    try {
      const jamendoUrl = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(
        jamendoClientId.trim(),
      )}&format=json&limit=8&fuzzytags=${encodeURIComponent(
        cleanQuery,
      )}&order=popularity_week`;
      const res = await fetch(jamendoUrl);
      if (res.ok) {
        const data = (await res.json()) as JamendoSearchResult;
        for (const item of data.results ?? []) {
          if (!item.audio) continue;
          tracks.push({
            id: `jamendo-${item.id ?? Math.random().toString(36).slice(2)}`,
            title: item.name || 'Untitled Track',
            artist: item.artist_name || 'Jamendo Artist',
            artwork: item.album_image || '',
            previewUrl: item.audio,
            source: 'Jamendo Safe',
            vibeTag: item.musicinfo?.tags?.genres?.[0] || cleanQuery,
          });
        }
      }
    } catch {
      // Continue with iTunes Search fallback
    }
  }

  try {
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      cleanQuery,
    )}&media=music&entity=song&limit=12`;
    const res = await fetch(itunesUrl);
    if (res.ok) {
      const data = (await res.json()) as ItunesSearchResult;
      for (const item of data.results ?? []) {
        if (!item.previewUrl) continue;
        const artwork = item.artworkUrl100
          ? item.artworkUrl100.replace('100x100', '300x300')
          : '';
        tracks.push({
          id: `itunes-${item.trackId ?? Math.random().toString(36).slice(2)}`,
          title: item.trackName || 'Untitled Preview',
          artist: item.artistName || 'Chart Artist',
          artwork,
          previewUrl: item.previewUrl,
          source: 'Viral Chart',
          vibeTag: item.primaryGenreName || cleanQuery,
        });
      }
    }
  } catch {
    // Return any tracks gathered so far
  }

  return tracks;
}
