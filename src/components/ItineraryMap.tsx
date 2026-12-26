import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  type GeoJSONSource,
} from 'maplibre-gl';
import { Compass, Layers, LocateFixed } from 'lucide-react';
import { MAP_STYLES, TRANSPORT_MODE_META } from '../data/catalog';
import { formatCurrency } from '../lib/currency';
import {
  buildRouteCoordinates,
  formatDistance,
  getCitiesBounds,
  getRouteMidpoint,
  haversineKm,
} from '../lib/geo';
import { ensureMapLibreWorker, isWebGLAvailable } from '../lib/maplibre';
import { useTripStore } from '../store/useTripStore';
import type { CityStop, CurrencyCode, MapStyleId, TransitLeg } from '../types/travel';

interface ItineraryMapProps {
  cities: CityStop[];
  legs: TransitLeg[];
  homeCurrency: CurrencyCode;
  onCityClick: (cityId: string) => void;
}

const ROUTE_SOURCE_ID = 'itinerary-routes';

interface RouteFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: {
      id: string;
      mode: TransitLeg['mode'];
      highlighted: boolean;
    };
    geometry: {
      type: 'LineString';
      coordinates: Array<[number, number]>;
    };
  }>;
}

function addRouteLayers(map: MapLibreMap, data: RouteFeatureCollection) {
  if (!map.getSource(ROUTE_SOURCE_ID)) {
    map.addSource(ROUTE_SOURCE_ID, {
      type: 'geojson',
      data,
    });
  } else {
    (map.getSource(ROUTE_SOURCE_ID) as GeoJSONSource).setData(data);
  }

  // Subtle white casing underneath for crisp readability over labels/roads
  if (!map.getLayer('routes-casing')) {
    map.addLayer({
      id: 'routes-casing',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#fbf9f5',
        'line-width': 5,
        'line-opacity': 0.85,
      },
    });
  }

  const modeStyles: Array<{
    id: string;
    mode: string;
    color: string;
    dash?: number[];
    width: number;
  }> = [
    { id: 'routes-flight', mode: 'flight', color: '#1e3a5f', dash: [2.5, 2], width: 2.5 },
    { id: 'routes-train', mode: 'train', color: '#264e36', width: 3 },
    { id: 'routes-drive', mode: 'drive', color: '#9a6b16', width: 2.75 },
    { id: 'routes-ferry', mode: 'ferry', color: '#346380', dash: [1.5, 2], width: 2.5 },
    { id: 'routes-bus', mode: 'bus', color: '#6b5e51', dash: [4, 2], width: 2.5 },
  ];

  for (const style of modeStyles) {
    if (!map.getLayer(style.id)) {
      map.addLayer({
        id: style.id,
        type: 'line',
        source: ROUTE_SOURCE_ID,
        filter: ['==', ['get', 'mode'], style.mode],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': style.color,
          'line-width': ['case', ['boolean', ['get', 'highlighted'], false], style.width + 1.8, style.width],
          'line-opacity': ['case', ['boolean', ['get', 'highlighted'], false], 1, 0.88],
          ...(style.dash ? { 'line-dasharray': style.dash } : {}),
        },
      });
    }
  }
}

export function ItineraryMap({
  cities,
  legs,
  homeCurrency,
  onCityClick,
}: ItineraryMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const midMarkersRef = useRef<Marker[]>([]);
  const appliedStyleRef = useRef<MapStyleId | null>(null);
  const lastBoundsKeyRef = useRef<string>('');

  const mapStyle = useTripStore((s) => s.mapStyle);
  const setMapStyle = useTripStore((s) => s.setMapStyle);
  const hoveredCityId = useTripStore((s) => s.hoveredCityId);
  const setHoveredCityId = useTripStore((s) => s.setHoveredCityId);
  const hoveredLegId = useTripStore((s) => s.hoveredLegId);

  const [webglSupported] = useState(() => isWebGLAvailable());
  const [styleLoadedCount, setStyleLoadedCount] = useState(0);

  const routeSegments = useMemo(() => {
    const legMap = new Map<string, TransitLeg>();
    for (const l of legs) {
      legMap.set(`${l.fromCityId}->${l.toCityId}`, l);
    }

    const segments: Array<{
      id: string;
      from: CityStop;
      to: CityStop;
      mode: TransitLeg['mode'];
      cost: number;
      currency: CurrencyCode;
      distanceKm: number;
      coords: Array<[number, number]>;
      midpoint: [number, number];
      highlighted: boolean;
    }> = [];

    for (let i = 0; i < cities.length - 1; i++) {
      const from = cities[i];
      const to = cities[i + 1];
      const leg = legMap.get(`${from.id}->${to.id}`);
      const mode = leg?.mode || 'train';
      const meta = TRANSPORT_MODE_META[mode];
      const coords = buildRouteCoordinates(
        [from.longitude, from.latitude],
        [to.longitude, to.latitude],
        meta.curved,
      );
      segments.push({
        id: leg?.id || `pair_${from.id}_${to.id}`,
        from,
        to,
        mode,
        cost: leg?.cost || 0,
        currency: leg?.currency || homeCurrency,
        distanceKm: haversineKm(from.latitude, from.longitude, to.latitude, to.longitude),
        coords,
        midpoint: getRouteMidpoint(coords),
        highlighted: Boolean(leg && hoveredLegId === leg.id),
      });
    }
    return segments;
  }, [cities, legs, homeCurrency, hoveredLegId]);

  const routesGeoJson = useMemo<RouteFeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: routeSegments.map((seg) => ({
        type: 'Feature',
        properties: {
          id: seg.id,
          mode: seg.mode,
          highlighted: seg.highlighted,
        },
        geometry: {
          type: 'LineString',
          coordinates: seg.coords,
        },
      })),
    }),
    [routeSegments],
  );

  const fitToRoute = () => {
    const map = mapRef.current;
    if (!map) return;
    if (cities.length === 0) {
      map.flyTo({ center: [14, 28], zoom: 1.7, duration: 700 });
      return;
    }
    if (cities.length === 1) {
      map.flyTo({
        center: [cities[0].longitude, cities[0].latitude],
        zoom: 7.5,
        duration: 850,
      });
      return;
    }
    const bounds = getCitiesBounds(cities);
    if (bounds) {
      map.fitBounds(bounds, {
        padding: { top: 72, bottom: 72, left: 72, right: 72 },
        maxZoom: 9.5,
        duration: 800,
      });
    }
  };

  // Initialize MapLibre map once
  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;
    ensureMapLibreWorker();

    const initialBounds = getCitiesBounds(cities);
    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLES[mapStyle].url,
      center: cities[0] ? [cities[0].longitude, cities[0].latitude] : [14, 28],
      zoom: cities.length === 1 ? 7 : 1.7,
      attributionControl: { compact: true },
    });

    appliedStyleRef.current = mapStyle;
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');

    map.on('style.load', () => {
      setStyleLoadedCount((c) => c + 1);
    });

    map.on('load', () => {
      if (initialBounds && cities.length >= 2) {
        map.fitBounds(initialBounds, {
          padding: { top: 72, bottom: 72, left: 72, right: 72 },
          maxZoom: 9.5,
          duration: 0,
        });
      }
      setStyleLoadedCount((c) => c + 1);
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      midMarkersRef.current.forEach((m) => m.remove());
      midMarkersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, [webglSupported]);

  // Swap OpenFreeMap style when toggled
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedStyleRef.current === mapStyle) return;
    appliedStyleRef.current = mapStyle;
    map.setStyle(MAP_STYLES[mapStyle].url);
  }, [mapStyle]);

  // Sync GeoJSON route lines
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    addRouteLayers(map, routesGeoJson);
  }, [routesGeoJson, styleLoadedCount]);

  // Sync city markers and midpoint leg labels
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    midMarkersRef.current.forEach((m) => m.remove());
    midMarkersRef.current = [];

    for (const seg of routeSegments) {
      if (cities.length < 2) continue;
      const meta = TRANSPORT_MODE_META[seg.mode];
      const badge = document.createElement('div');
      badge.className = 'flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium shadow-sm cursor-default select-none transition-transform';
      badge.style.background = seg.highlighted ? meta.color : 'rgba(251, 249, 245, 0.94)';
      badge.style.color = seg.highlighted ? '#ffffff' : '#1c1917';
      badge.style.border = `1px solid ${seg.highlighted ? meta.color : '#d4cbb9'}`;
      badge.style.whiteSpace = 'nowrap';
      const costText = seg.cost > 0 ? ` · ${formatCurrency(seg.cost, seg.currency)}` : '';
      badge.textContent = `${meta.label}${costText || ` · ${formatDistance(seg.distanceKm)}`}`;

      const marker = new Marker({ element: badge, anchor: 'center' })
        .setLngLat(seg.midpoint)
        .addTo(map);
      midMarkersRef.current.push(marker);
    }

    cities.forEach((city, idx) => {
      const isHovered = hoveredCityId === city.id;
      const wrap = document.createElement('button');
      wrap.type = 'button';
      wrap.setAttribute('aria-label', `Open ${city.name} city map`);
      wrap.className = 'group flex flex-col items-center cursor-pointer focus:outline-none';

      const dot = document.createElement('span');
      dot.className =
        'w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-semibold shadow-md transition-transform duration-150';
      dot.style.backgroundColor = isHovered ? '#1e3a5f' : '#1c1917';
      dot.style.color = '#fbf9f5';
      dot.style.border = '2.5px solid #fbf9f5';
      if (isHovered) dot.style.transform = 'scale(1.16)';
      dot.textContent = String(idx + 1).padStart(2, '0');

      const label = document.createElement('span');
      label.className =
        'mt-1 px-2 py-0.5 rounded bg-ivory/95 border border-hairline text-[11px] font-semibold text-ink shadow-sm whitespace-nowrap';
      label.textContent = city.name;

      wrap.appendChild(dot);
      wrap.appendChild(label);

      wrap.addEventListener('click', (e) => {
        e.stopPropagation();
        onCityClick(city.id);
      });
      wrap.addEventListener('mouseenter', () => setHoveredCityId(city.id));
      wrap.addEventListener('mouseleave', () => setHoveredCityId(null));

      const marker = new Marker({ element: wrap, anchor: 'center' })
        .setLngLat([city.longitude, city.latitude])
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [cities, routeSegments, hoveredCityId, onCityClick, setHoveredCityId]);

  // Auto-refit camera when the set of cities changes
  useEffect(() => {
    const key = cities.map((c) => c.id).join('|');
    if (key === lastBoundsKeyRef.current) return;
    lastBoundsKeyRef.current = key;
    const map = mapRef.current;
    if (!map) return;
    if (cities.length > 0) {
      fitToRoute();
    }
  }, [cities]);

  if (!webglSupported) {
    return (
      <div className="relative w-full h-full bg-limestone flex items-center justify-center p-8">
        <div className="max-w-md text-center bg-ivory border border-hairline rounded-xl p-8">
          <Compass className="w-8 h-8 text-lapis mx-auto mb-3" />
          <h3 className="font-display text-lg font-medium text-ink mb-2">
            Interactive map unavailable
          </h3>
          <p className="text-sm text-ink-secondary mb-4">
            This browser context does not support WebGL map tiles. Your itinerary stops remain fully editable in the side panel:
          </p>
          <div className="flex flex-wrap justify-center gap-2 text-xs text-ink-secondary">
            {cities.map((c, idx) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onCityClick(c.id)}
                className="px-3 py-1.5 rounded-lg border border-hairline-strong bg-paper hover:bg-lapis-soft hover:text-lapis transition-colors"
              >
                {String(idx + 1).padStart(2, '0')}. {c.name}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative w-full h-full bg-limestone overflow-hidden ${
        mapStyle === 'positron' ? 'map-editorial-tint' : ''
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Floating top-right map controls */}
      <div className="absolute top-3.5 right-3.5 z-10 flex items-center gap-2">
        <div className="flex items-center p-1 bg-paper/95 backdrop-blur-sm border border-hairline-strong rounded-lg shadow-sm">
          {(['positron', 'liberty'] as MapStyleId[]).map((styleId) => {
            const active = mapStyle === styleId;
            return (
              <button
                key={styleId}
                type="button"
                onClick={() => setMapStyle(styleId)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  active
                    ? 'bg-ivory text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {styleId === 'positron' && <Layers className="w-3 h-3" />}
                {MAP_STYLES[styleId].label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={fitToRoute}
          title="Fit full route"
          aria-label="Fit full route"
          className="p-2 bg-paper/95 backdrop-blur-sm border border-hairline-strong rounded-lg shadow-sm text-ink-secondary hover:text-ink hover:bg-ivory transition-colors"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      {/* Subtle route legend */}
      {cities.length >= 2 && (
        <div className="hidden sm:flex absolute bottom-3.5 left-3.5 z-10 items-center gap-3.5 px-3 py-1.5 bg-paper/92 backdrop-blur-sm border border-hairline rounded-lg text-[11px] text-ink-secondary">
          {(['flight', 'train', 'drive', 'ferry', 'bus'] as const).map((mode) => {
            const used = routeSegments.some((s) => s.mode === mode);
            if (!used) return null;
            const meta = TRANSPORT_MODE_META[mode];
            return (
              <span key={mode} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block w-4 h-0 border-t-2"
                  style={{
                    borderColor: meta.color,
                    borderTopStyle: meta.dash ? 'dashed' : 'solid',
                  }}
                />
                {meta.label}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
