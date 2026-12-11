// Place search for the Light planner, free and without API keys:
// 1. OpenStreetMap Nominatim. Usage policy (https://operations.osmfoundation.org/policies/nominatim/):
//    identify the app, at most one request per second, no search-as-you-type (we search on submit).
// 2. When Nominatim finds nothing (Polish exonyms of regions such as "Lofoty" or "Dolomity" are often
//    missing in OSM), the Polish Wikipedia search, keeping articles that have coordinates.

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const WIKI_ENDPOINT = 'https://pl.wikipedia.org/w/api.php';
const USER_AGENT = 'GoldenSpot/1.0 (photo spot planner)';
// Browsers drop User-Agent set by a page (they send Referer); native apps send it. Wikipedia also reads
// Api-User-Agent, which browsers do send (it is allowed by Wikipedia's CORS headers).
const NOMINATIM_HEADERS = { 'User-Agent': USER_AGENT, Accept: 'application/json' };
const WIKI_HEADERS = { ...NOMINATIM_HEADERS, 'Api-User-Agent': USER_AGENT };
const TIMEOUT_MS = 10_000;
const MIN_INTERVAL_MS = 1_100;

export interface Place {
  id: string;
  /** "Reine". */
  name: string;
  /** "Moskenes, Nordland, Norwegia". */
  detail: string;
  latitude: number;
  longitude: number;
  /** Map span (degrees) that fits the place: small for a peak, large for a region. */
  delta: number;
}

let lastRequest = 0;

interface NominatimResult {
  place_id?: number;
  lat?: string;
  lon?: string;
  name?: string;
  display_name?: string;
  boundingbox?: string[];
}

interface WikiPage {
  pageid: number;
  index: number;
  title: string;
  description?: string;
  coordinates?: { lat: number; lon: number }[];
}

/** Up to 6 places matching `query`. Throws a Polish message on failure. */
export async function searchPlaces(query: string): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const places = await searchNominatim(q);
  if (places.length > 0) return places;
  try {
    return await searchWikipedia(q);
  } catch {
    return []; // the fallback failing is just "nothing found"
  }
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (response.status === 429) throw new Error('Za dużo wyszukiwań. Spróbuj ponownie za chwilę.');
    if (!response.ok) throw new Error('Wyszukiwarka miejsc jest chwilowo niedostępna.');
    return (await response.json()) as T;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Wyszukiwanie trwało za długo. Sprawdź połączenie.');
    if (e instanceof Error && /Za dużo|niedostępna/.test(e.message)) throw e;
    throw new Error('Nie udało się wyszukać miejsca. Sprawdź połączenie z internetem.');
  } finally {
    clearTimeout(timer);
  }
}

/** Polish Wikipedia articles with coordinates ("Lofoty" -> archipelag u wybrzeży Norwegii). */
async function searchWikipedia(q: string): Promise<Place[]> {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: q,
    gsrlimit: '5',
    prop: 'coordinates|description',
    colimit: 'max',
  });
  const data = await fetchJson<{ query?: { pages?: Record<string, WikiPage> } }>(`${WIKI_ENDPOINT}?${params.toString()}`, WIKI_HEADERS);
  return Object.values(data.query?.pages ?? {})
    .filter((p) => p.coordinates?.[0])
    .sort((a, b) => a.index - b.index)
    .slice(0, 3)
    .map((p) => ({
      id: `wiki-${p.pageid}`,
      name: p.title,
      detail: p.description ? `${p.description} · Wikipedia` : 'Wikipedia',
      latitude: p.coordinates![0].lat,
      longitude: p.coordinates![0].lon,
      delta: 0.6,
    }));
}

async function searchNominatim(q: string): Promise<Place[]> {
  const wait = lastRequest + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequest = Date.now();

  const params = new URLSearchParams({ q, format: 'jsonv2', limit: '6', 'accept-language': 'pl' });
  const results = await fetchJson<NominatimResult[]>(`${ENDPOINT}?${params.toString()}`, NOMINATIM_HEADERS);
  return results.flatMap((r) => {
    const latitude = Number(r.lat);
    const longitude = Number(r.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    const parts = (r.display_name ?? '').split(',').map((p) => p.trim()).filter(Boolean);
    const name = r.name || parts[0] || `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`;
    const detail = parts.filter((p) => p !== name).slice(-3).join(', ');
    const box = (r.boundingbox ?? []).map(Number);
    const span = box.length === 4 && box.every(Number.isFinite) ? Math.max(box[1] - box[0], box[3] - box[2]) : 0.1;
    return [{ id: String(r.place_id ?? `${latitude},${longitude}`), name, detail, latitude, longitude, delta: Math.min(8, Math.max(0.04, span * 1.3)) }];
  });
}
