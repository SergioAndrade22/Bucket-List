import { useEffect, useRef, useState } from 'react';
import { Loader2, MapPin, Plus, Search } from 'lucide-react';
import { CURATED_CITIES } from '../data/catalog';
import type { GeocodeResult } from '../types/travel';

interface CitySearchInputProps {
  kind: 'city' | 'place';
  placeholder: string;
  nearLat?: number;
  nearLng?: number;
  onSelect: (result: GeocodeResult) => void;
  showCuratedWhenEmpty?: boolean;
}

const geocodeCache = new Map<string, { items: GeocodeResult[]; expiresAt: number }>();

async function searchPhoton(
  q: string,
  nearLat: number | undefined,
  nearLng: number | undefined,
  signal: AbortSignal,
): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    q,
    limit: '7',
    lang: 'en',
  });
  if (
    typeof nearLat === 'number' &&
    typeof nearLng === 'number' &&
    Number.isFinite(nearLat) &&
    Number.isFinite(nearLng)
  ) {
    params.set('lat', String(nearLat));
    params.set('lon', String(nearLng));
  }

  const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);

  const raw = (await res.json()) as {
    features?: Array<{
      geometry: { coordinates: [number, number] };
      properties: {
        osm_id?: number;
        name?: string;
        city?: string;
        state?: string;
        country?: string;
        street?: string;
      };
    }>;
  };

  return (raw.features || [])
    .map((feat, idx) => {
      const [lon, lat] = feat.geometry?.coordinates || [];
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const p = feat.properties || {};
      const name = p.name || p.city || p.street || q;
      const parts = [
        name,
        p.city && p.city !== name ? p.city : '',
        p.state || '',
        p.country || '',
      ].filter(Boolean);
      const entry: GeocodeResult = {
        id: `pho_${p.osm_id || idx}_${Math.round(lat * 1000)}`,
        name,
        country: p.country || '',
        region: p.state || p.city || undefined,
        displayName: parts.join(', '),
        latitude: lat,
        longitude: lon,
      };
      return entry;
    })
    .filter((entry): entry is GeocodeResult => entry !== null);
}

async function searchNominatim(
  q: string,
  kind: 'city' | 'place',
  nearLat: number | undefined,
  nearLng: number | undefined,
  signal: AbortSignal,
): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    addressdetails: '1',
    limit: '7',
    'accept-language': 'en',
  });
  if (kind === 'city') {
    params.set('featuretype', 'city');
  } else if (
    typeof nearLat === 'number' &&
    typeof nearLng === 'number' &&
    Number.isFinite(nearLat) &&
    Number.isFinite(nearLng)
  ) {
    const delta = 0.28;
    params.set(
      'viewbox',
      `${nearLng - delta},${nearLat + delta},${nearLng + delta},${nearLat - delta}`,
    );
    params.set('bounded', '0');
  }

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!res.ok) throw new Error(`Nominatim HTTP ${res.status}`);

  const raw = (await res.json()) as Array<{
    place_id: number;
    name?: string;
    display_name: string;
    lat: string;
    lon: string;
    address?: {
      city?: string;
      town?: string;
      village?: string;
      municipality?: string;
      state?: string;
      country?: string;
    };
  }>;

  return raw
    .map((item) => {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const addr = item.address || {};
      const cityName =
        item.name ||
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        item.display_name.split(',')[0]?.trim() ||
        q;
      const entry: GeocodeResult = {
        id: `nom_${item.place_id}`,
        name: cityName,
        country: addr.country || '',
        region: addr.state || undefined,
        displayName: item.display_name,
        latitude: lat,
        longitude: lon,
      };
      return entry;
    })
    .filter((entry): entry is GeocodeResult => entry !== null);
}

export function CitySearchInput({
  kind,
  placeholder,
  nearLat,
  nearLng,
  onSelect,
  showCuratedWhenEmpty = true,
}: CitySearchInputProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(kind === 'city' && showCuratedWhenEmpty ? CURATED_CITIES.slice(0, 6) : []);
      setLoading(false);
      setStatusNote('');
      return;
    }

    // Immediate local matches while remote geocode runs
    const localMatches =
      kind === 'city'
        ? CURATED_CITIES.filter(
            (c) =>
              c.name.toLowerCase().includes(trimmed.toLowerCase()) ||
              c.country.toLowerCase().includes(trimmed.toLowerCase()),
          ).slice(0, 5)
        : [];
    if (localMatches.length > 0) {
      setResults(localMatches);
    }

    const cacheKey = `${kind}|${trimmed.toLowerCase()}|${nearLat ? nearLat.toFixed(1) : ''}|${nearLng ? nearLng.toFixed(1) : ''}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      setResults(cached.items);
      setLoading(false);
      setStatusNote('');
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setStatusNote('');
      try {
        let live: GeocodeResult[] = [];
        let remoteFailed = false;
        try {
          live = await searchPhoton(trimmed, nearLat, nearLng, controller.signal);
        } catch (photonErr) {
          if ((photonErr as Error).name === 'AbortError') throw photonErr;
          remoteFailed = true;
        }

        if (live.length === 0) {
          try {
            live = await searchNominatim(trimmed, kind, nearLat, nearLng, controller.signal);
            remoteFailed = false;
          } catch (nomErr) {
            if ((nomErr as Error).name === 'AbortError') throw nomErr;
            remoteFailed = true;
          }
        }

        if (live.length > 0) {
          if (geocodeCache.size > 150) {
            const oldest = geocodeCache.keys().next().value;
            if (oldest) geocodeCache.delete(oldest);
          }
          geocodeCache.set(cacheKey, { items: live, expiresAt: Date.now() + 1000 * 60 * 30 });
          setResults(live);
        } else if (localMatches.length > 0) {
          setResults(localMatches);
        } else {
          setResults([]);
          setStatusNote(
            remoteFailed
              ? 'Live lookup unavailable — try another spelling or click the map directly.'
              : 'No matches found.',
          );
        }
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          if (localMatches.length === 0) {
            setStatusNote('Search is momentarily offline.');
          }
        }
      } finally {
        setLoading(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, kind, nearLat, nearLng, showCuratedWhenEmpty]);

  const handlePick = (item: GeocodeResult) => {
    onSelect(item);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-9 pr-9 py-2.5 text-sm bg-ivory border border-hairline-strong rounded-lg text-ink placeholder:text-ink-muted transition-colors hover:border-ink-muted"
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-lapis animate-spin absolute right-3 pointer-events-none" />
        )}
      </div>

      {open && (results.length > 0 || statusNote) && (
        <div className="absolute left-0 right-0 mt-1.5 bg-ivory border border-hairline-strong rounded-xl shadow-lg py-1.5 z-40 max-h-64 overflow-y-auto editorial-scroll">
          {query.trim().length < 2 && kind === 'city' && (
            <p className="px-3.5 py-1 text-[11px] font-medium text-ink-muted">
              Popular destinations
            </p>
          )}
          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePick(item)}
              className="w-full px-3.5 py-2 text-left hover:bg-limestone transition-colors flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-lapis mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                  <p className="text-xs text-ink-muted truncate">
                    {item.displayName || item.country}
                  </p>
                </div>
              </div>
              <Plus className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            </button>
          ))}
          {statusNote && results.length === 0 && (
            <p className="px-3.5 py-2.5 text-xs text-ink-muted">{statusNote}</p>
          )}
        </div>
      )}
    </div>
  );
}
