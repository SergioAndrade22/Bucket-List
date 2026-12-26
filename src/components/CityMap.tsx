import { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
} from 'maplibre-gl';
import { Compass, Layers, LocateFixed, MapPinPlus } from 'lucide-react';
import { MAP_STYLES, PIN_CATEGORY_META } from '../data/catalog';
import { formatCurrency } from '../lib/currency';
import { ensureMapLibreWorker, isWebGLAvailable } from '../lib/maplibre';
import { useTripStore } from '../store/useTripStore';
import type { CityPin, CityStop, MapStyleId } from '../types/travel';

interface CityMapProps {
  city: CityStop;
  pins: CityPin[];
  selectedPinId: string | null;
  pinDropMode: boolean;
  onTogglePinDropMode: () => void;
  onMapDropPin: (lat: number, lng: number) => void;
  onSelectPin: (pinId: string) => void;
}

export function CityMap({
  city,
  pins,
  selectedPinId,
  pinDropMode,
  onTogglePinDropMode,
  onMapDropPin,
  onSelectPin,
}: CityMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const lastCityIdRef = useRef<string>(city.id);
  const appliedStyleRef = useRef<MapStyleId | null>(null);
  const pinDropRef = useRef<boolean>(pinDropMode);
  const onDropRef = useRef(onMapDropPin);

  const mapStyle = useTripStore((s) => s.mapStyle);
  const setMapStyle = useTripStore((s) => s.setMapStyle);
  const [webglSupported] = useState(() => isWebGLAvailable());

  useEffect(() => {
    pinDropRef.current = pinDropMode;
    const map = mapRef.current;
    if (map) {
      map.getCanvas().style.cursor = pinDropMode ? 'crosshair' : '';
    }
  }, [pinDropMode]);

  useEffect(() => {
    onDropRef.current = onMapDropPin;
  }, [onMapDropPin]);

  // Initialize MapLibre once
  useEffect(() => {
    if (!webglSupported || !containerRef.current || mapRef.current) return;
    ensureMapLibreWorker();

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLES[mapStyle].url,
      center: [city.longitude, city.latitude],
      zoom: 12.6,
      attributionControl: { compact: true },
    });

    appliedStyleRef.current = mapStyle;
    map.addControl(new NavigationControl({ showCompass: true }), 'bottom-right');

    map.on('click', (e) => {
      if (pinDropRef.current) {
        onDropRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    });

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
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

  // Smooth flyTo when city changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lastCityIdRef.current === city.id) return;
    lastCityIdRef.current = city.id;
    map.flyTo({
      center: [city.longitude, city.latitude],
      zoom: 12.6,
      duration: 900,
    });
  }, [city.id, city.latitude, city.longitude]);

  // Sync pin markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    pins.forEach((pin, idx) => {
      const meta = PIN_CATEGORY_META[pin.category];
      const isSelected = selectedPinId === pin.id;

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', pin.title);
      el.className = 'flex flex-col items-center cursor-pointer focus:outline-none';

      const dot = document.createElement('span');
      dot.className =
        'w-7 h-7 rounded-full flex items-center justify-center font-mono text-[11px] font-semibold text-white shadow-md transition-transform duration-150';
      dot.style.backgroundColor = meta.color;
      dot.style.border = isSelected ? '3px solid #1c1917' : '2px solid #fbf9f5';
      if (isSelected) dot.style.transform = 'scale(1.22)';
      dot.textContent = String(idx + 1);

      el.appendChild(dot);

      if (isSelected) {
        const tag = document.createElement('span');
        tag.className =
          'mt-1 px-2 py-0.5 rounded bg-ivory border border-hairline-strong text-[11px] font-semibold text-ink shadow-sm whitespace-nowrap max-w-[160px] truncate';
        tag.textContent = pin.title;
        el.appendChild(tag);
      }

      const costText = pin.cost > 0 ? ` · ${formatCurrency(pin.cost, pin.currency)}` : '';
      const popupHtml = document.createElement('div');
      popupHtml.className = 'min-w-[170px] max-w-[230px]';
      const titleEl = document.createElement('p');
      titleEl.className = 'font-display text-sm font-medium text-ink leading-snug';
      titleEl.textContent = pin.title;
      const metaEl = document.createElement('p');
      metaEl.className = 'text-[11px] text-ink-muted mt-0.5';
      metaEl.textContent = `${meta.label} · Day ${pin.dayNumber}${costText}`;
      popupHtml.appendChild(titleEl);
      popupHtml.appendChild(metaEl);
      if (pin.notes) {
        const noteEl = document.createElement('p');
        noteEl.className = 'text-xs text-ink-secondary mt-1.5 line-clamp-2';
        noteEl.textContent = pin.notes;
        popupHtml.appendChild(noteEl);
      }

      const popup = new Popup({ offset: 18, closeButton: false, maxWidth: '240px' }).setDOMContent(
        popupHtml,
      );

      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectPin(pin.id);
      });

      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat([pin.longitude, pin.latitude])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [pins, selectedPinId, onSelectPin]);

  // Fly smoothly to selected pin
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPinId) return;
    const pin = pins.find((p) => p.id === selectedPinId);
    if (!pin) return;
    map.flyTo({
      center: [pin.longitude, pin.latitude],
      zoom: Math.max(map.getZoom(), 13.8),
      duration: 600,
    });
  }, [selectedPinId, pins]);

  const handleRecenterCity = () => {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [city.longitude, city.latitude],
      zoom: 12.6,
      duration: 650,
    });
  };

  if (!webglSupported) {
    return (
      <div className="relative w-full h-full bg-limestone flex items-center justify-center p-8">
        <div className="max-w-md text-center bg-ivory border border-hairline rounded-xl p-8">
          <Compass className="w-8 h-8 text-lapis mx-auto mb-3" />
          <h3 className="font-display text-lg font-medium text-ink mb-2">
            {city.name} map unavailable
          </h3>
          <p className="text-sm text-ink-secondary mb-4">
            WebGL is unavailable in this browser context. You can still search places, manage pins, and record notes in the side panel.
          </p>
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

      {/* Top-left drop-pin mode banner/toggle */}
      <div className="absolute top-3.5 left-3.5 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={onTogglePinDropMode}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border shadow-sm transition-colors whitespace-nowrap ${
            pinDropMode
              ? 'bg-lapis text-white border-lapis'
              : 'bg-paper/95 text-ink border-hairline-strong hover:bg-ivory'
          }`}
        >
          <MapPinPlus className="w-3.5 h-3.5" />
          {pinDropMode ? 'Click map to place pin' : 'Drop pin on map'}
        </button>
      </div>

      {/* Top-right style switcher & recenter */}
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
                  active ? 'bg-ivory text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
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
          onClick={handleRecenterCity}
          title={`Recenter on ${city.name}`}
          aria-label={`Recenter on ${city.name}`}
          className="p-2 bg-paper/95 backdrop-blur-sm border border-hairline-strong rounded-lg shadow-sm text-ink-secondary hover:text-ink hover:bg-ivory transition-colors"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
      </div>

      {pinDropMode && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 px-4 py-2 rounded-full bg-ink text-paper text-xs font-medium shadow-lg whitespace-nowrap">
          Tap anywhere inside {city.name} to drop a location pin
        </div>
      )}
    </div>
  );
}
