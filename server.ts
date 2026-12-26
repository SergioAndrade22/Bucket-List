import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_CURRENCIES = new Set([
  'USD',
  'EUR',
  'GBP',
  'JPY',
  'CHF',
  'CAD',
  'AUD',
  'MXN',
  'THB',
  'KRW',
  'BRL',
  'SGD',
]);

interface GeocodeItem {
  id: string;
  name: string;
  country: string;
  region?: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

interface RatesCacheEntry {
  base: string;
  rates: Record<string, number>;
  updatedAt: string;
  expiresAt: number;
}

const ratesCache = new Map<string, RatesCacheEntry>();
const geocodeCache = new Map<string, { items: GeocodeItem[]; expiresAt: number }>();

async function queryNominatim(
  q: string,
  kind: string,
  nearLat?: number,
  nearLng?: number,
): Promise<GeocodeItem[]> {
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
    headers: {
      'User-Agent': 'BucketListTravelJournal/1.0 (https://bucketlist.example)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(4500),
  });

  if (!res.ok) {
    throw new Error(`Nominatim HTTP ${res.status}`);
  }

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
      const region = addr.state || undefined;
      const country = addr.country || '';
      const entry: GeocodeItem = {
        id: `nom_${item.place_id}`,
        name: cityName,
        country,
        region,
        displayName: item.display_name,
        latitude: lat,
        longitude: lon,
      };
      return entry;
    })
    .filter((entry): entry is GeocodeItem => entry !== null);
}

async function queryPhoton(
  q: string,
  nearLat?: number,
  nearLng?: number,
): Promise<GeocodeItem[]> {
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
    signal: AbortSignal.timeout(4500),
  });

  if (!res.ok) {
    throw new Error(`Photon HTTP ${res.status}`);
  }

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
      const parts = [name, p.city && p.city !== name ? p.city : '', p.state || '', p.country || ''].filter(Boolean);
      const entry: GeocodeItem = {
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
    .filter((entry): entry is GeocodeItem => entry !== null);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/geocode', async (req, res) => {
    const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const kind = req.query.kind === 'place' ? 'place' : 'city';
    const nearLat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const nearLng = req.query.lng !== undefined ? Number(req.query.lng) : undefined;

    if (rawQuery.length < 2 || rawQuery.length > 120) {
      res.json({ results: [], source: 'empty' });
      return;
    }

    const cacheKey = `${kind}|${rawQuery.toLowerCase()}|${nearLat ? nearLat.toFixed(1) : ''}|${nearLng ? nearLng.toFixed(1) : ''}`;
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ results: cached.items, source: 'cache' });
      return;
    }

    try {
      let items = await queryPhoton(rawQuery, nearLat, nearLng);
      if (items.length === 0) {
        items = await queryNominatim(rawQuery, kind, nearLat, nearLng);
      }
      if (items.length > 0) {
        if (geocodeCache.size > 200) {
          const oldest = geocodeCache.keys().next().value;
          if (oldest) geocodeCache.delete(oldest);
        }
        geocodeCache.set(cacheKey, { items, expiresAt: Date.now() + 1000 * 60 * 30 });
      }
      res.json({ results: items, source: 'live' });
    } catch {
      try {
        const items = await queryNominatim(rawQuery, kind, nearLat, nearLng);
        res.json({ results: items, source: 'live' });
      } catch {
        res.json({ results: [], source: 'unavailable' });
      }
    }
  });

  app.get('/api/rates', async (req, res) => {
    const requested = typeof req.query.base === 'string' ? req.query.base.toUpperCase() : 'USD';
    const base = ALLOWED_CURRENCIES.has(requested) ? requested : 'USD';
    const cached = ratesCache.get(base);

    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        base: cached.base,
        rates: cached.rates,
        updatedAt: cached.updatedAt,
        source: 'live',
      });
      return;
    }

    const symbols = Array.from(ALLOWED_CURRENCIES)
      .filter((code) => code !== base)
      .join(',');

    try {
      const response = await fetch(
        `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(symbols)}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        },
      );
      if (!response.ok) {
        throw new Error(`Frankfurter HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        base: string;
        date: string;
        rates: Record<string, number>;
      };
      const rates: Record<string, number> = { ...data.rates, [base]: 1 };
      const updatedAt = data.date || new Date().toISOString().slice(0, 10);
      ratesCache.set(base, {
        base,
        rates,
        updatedAt,
        expiresAt: Date.now() + 1000 * 60 * 60 * 6,
      });
      res.json({ base, rates, updatedAt, source: 'live' });
    } catch {
      res.status(503).json({
        error: 'Exchange rate service unavailable',
        source: 'fallback',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bucket List server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
