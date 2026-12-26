import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, MapPin, Plus, Trash2, X } from 'lucide-react';
import { CURRENCIES, PIN_CATEGORY_META } from '../data/catalog';
import { formatCurrency } from '../lib/currency';
import { formatCoordPair } from '../lib/geo';
import { useTripStore } from '../store/useTripStore';
import {
  CURRENCY_CODES,
  FIELD_LIMITS,
  PIN_CATEGORIES,
  type CityPin,
  type CurrencyCode,
  type GeocodeResult,
  type PinCategory,
} from '../types/travel';
import { CityMap } from './CityMap';
import { CitySearchInput } from './CitySearchInput';

interface PinEditorPanelProps {
  pin: CityPin;
  onClose: () => void;
  onDelete: () => void;
}

function PinEditorPanel({ pin, onClose, onDelete }: PinEditorPanelProps) {
  const updatePin = useTripStore((s) => s.updatePin);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ duration: 0.18 }}
      className="mt-3 p-4 bg-ivory border border-hairline-strong rounded-xl space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-ink-muted">Edit pinned place</p>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete pin"
            className="p-1.5 rounded text-ink-muted hover:text-oxblood hover:bg-oxblood-soft transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pin editor"
            className="p-1.5 rounded text-ink-muted hover:text-ink hover:bg-limestone transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div>
        <label className="block text-[11px] text-ink-muted mb-1">Place name</label>
        <input
          type="text"
          maxLength={FIELD_LIMITS.pinTitleMax}
          value={pin.title}
          onChange={(e) => updatePin(pin.id, { title: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-paper border border-hairline-strong rounded-lg text-ink"
        />
      </div>

      <div className="grid grid-cols-[1fr_76px] gap-2.5">
        <div>
          <label className="block text-[11px] text-ink-muted mb-1">Category</label>
          <select
            value={pin.category}
            onChange={(e) => updatePin(pin.id, { category: e.target.value as PinCategory })}
            className="w-full px-2.5 py-2 text-xs bg-paper border border-hairline-strong rounded-lg text-ink"
          >
            {PIN_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {PIN_CATEGORY_META[cat].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-ink-muted mb-1">Day</label>
          <input
            type="number"
            min={1}
            max={365}
            value={pin.dayNumber}
            onChange={(e) =>
              updatePin(pin.id, { dayNumber: Math.max(1, Number(e.target.value) || 1) })
            }
            className="w-full px-2.5 py-2 text-xs font-mono tabular-nums text-center bg-paper border border-hairline-strong rounded-lg text-ink"
          />
        </div>
      </div>

      <div className="grid grid-cols-[1fr_92px] gap-2.5">
        <div>
          <label className="block text-[11px] text-ink-muted mb-1">Estimated cost</label>
          <input
            type="number"
            min="0"
            step="any"
            value={pin.cost === 0 ? '' : pin.cost}
            placeholder="0"
            onChange={(e) =>
              updatePin(pin.id, { cost: Math.max(0, Number(e.target.value) || 0) })
            }
            className="w-full px-2.5 py-2 text-xs font-mono tabular-nums bg-paper border border-hairline-strong rounded-lg text-ink"
          />
        </div>
        <div>
          <label className="block text-[11px] text-ink-muted mb-1">Currency</label>
          <select
            value={pin.currency}
            onChange={(e) => updatePin(pin.id, { currency: e.target.value as CurrencyCode })}
            className="w-full px-2 py-2 text-xs bg-paper border border-hairline-strong rounded-lg text-ink"
          >
            {CURRENCY_CODES.map((c) => (
              <option key={c} value={c} title={CURRENCIES[c].name}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-[11px] text-ink-muted mb-1">Address / neighborhood</label>
        <input
          type="text"
          maxLength={FIELD_LIMITS.addressMax}
          value={pin.address}
          placeholder="Street address or district"
          onChange={(e) => updatePin(pin.id, { address: e.target.value })}
          className="w-full px-3 py-1.5 text-xs bg-paper border border-hairline-strong rounded-lg text-ink"
        />
      </div>

      <div>
        <label className="block text-[11px] text-ink-muted mb-1">Journal notes</label>
        <textarea
          rows={3}
          maxLength={FIELD_LIMITS.pinNotesMax}
          value={pin.notes}
          placeholder="Reservation details, best light, dishes to order..."
          onChange={(e) => updatePin(pin.id, { notes: e.target.value })}
          className="w-full px-3 py-2 text-xs bg-paper border border-hairline-strong rounded-lg text-ink resize-none leading-relaxed"
        />
      </div>

      <p className="text-[11px] font-mono text-ink-muted tabular-nums">
        {formatCoordPair(pin.latitude, pin.longitude)}
      </p>
    </motion.div>
  );
}

export function CityView() {
  const trips = useTripStore((s) => s.trips);
  const allCities = useTripStore((s) => s.cities);
  const allPins = useTripStore((s) => s.pins);
  const activeTripId = useTripStore((s) => s.activeTripId);
  const activeCityId = useTripStore((s) => s.activeCityId);
  const selectedPinId = useTripStore((s) => s.selectedPinId);
  const selectCity = useTripStore((s) => s.selectCity);
  const setActiveTab = useTripStore((s) => s.setActiveTab);
  const setSelectedPinId = useTripStore((s) => s.setSelectedPinId);
  const addPin = useTripStore((s) => s.addPin);
  const deletePin = useTripStore((s) => s.deletePin);
  const updateCity = useTripStore((s) => s.updateCity);

  const [categoryFilter, setCategoryFilter] = useState<PinCategory | 'all'>('all');
  const [pinDropMode, setPinDropMode] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'map'>('list');

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;
  const tripCities = useMemo(
    () =>
      allCities
        .filter((c) => c.tripId === activeTripId)
        .sort((a, b) => a.order - b.order),
    [allCities, activeTripId],
  );

  const activeCity =
    tripCities.find((c) => c.id === activeCityId) ?? tripCities[0] ?? null;

  const cityPins = useMemo(
    () =>
      activeCity
        ? allPins
            .filter((p) => p.cityId === activeCity.id)
            .sort((a, b) => a.dayNumber - b.dayNumber || a.createdAt.localeCompare(b.createdAt))
        : [],
    [allPins, activeCity],
  );

  const visiblePins = useMemo(
    () =>
      categoryFilter === 'all'
        ? cityPins
        : cityPins.filter((p) => p.category === categoryFilter),
    [cityPins, categoryFilter],
  );

  const selectedPin = cityPins.find((p) => p.id === selectedPinId) ?? null;

  const handlePlaceSelect = (place: GeocodeResult) => {
    if (!activeCity) return;
    addPin({
      cityId: activeCity.id,
      title: place.name,
      category: 'sightseeing',
      latitude: place.latitude,
      longitude: place.longitude,
      address: place.displayName || place.country,
      currency: activeTrip?.homeCurrency || 'USD',
    });
    setCategoryFilter('all');
  };

  const handleMapDropPin = (lat: number, lng: number) => {
    if (!activeCity) return;
    addPin({
      cityId: activeCity.id,
      title: 'New pinned spot',
      category: 'sightseeing',
      latitude: lat,
      longitude: lng,
      currency: activeTrip?.homeCurrency || 'USD',
    });
    setPinDropMode(false);
    setCategoryFilter('all');
    setMobilePane('list');
  };

  if (!activeTrip || !activeCity) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-paper">
        <div className="max-w-md text-center">
          <MapPin className="w-8 h-8 text-lapis mx-auto mb-3" />
          <h2 className="font-display text-2xl font-medium text-ink mb-2">
            Pick a city to explore
          </h2>
          <p className="text-sm text-ink-secondary mb-5">
            Add at least one city to your itinerary to zoom into street maps, drop pins, and collect field notes.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('itinerary')}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to Itinerary
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {/* Mobile Pins / Map toggle */}
      <div className="lg:hidden px-4 py-2 bg-paper border-b border-hairline flex items-center justify-center shrink-0">
        <div className="inline-flex p-1 bg-limestone rounded-lg w-full max-w-xs">
          <button
            type="button"
            onClick={() => setMobilePane('list')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mobilePane === 'list' ? 'bg-ivory text-ink shadow-xs' : 'text-ink-muted'
            }`}
          >
            Pins ({cityPins.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('map')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mobilePane === 'map' ? 'bg-ivory text-ink shadow-xs' : 'text-ink-muted'
            }`}
          >
            {activeCity.name} Map
          </button>
        </div>
      </div>

      {/* Sidebar */}
      <aside
        className={`w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-paper border-r border-hairline flex flex-col min-h-0 ${
          mobilePane === 'map' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {/* Header + City Switcher */}
        <div className="px-5 pt-4 pb-4 border-b border-hairline">
          <div className="flex items-center justify-between gap-2 mb-3">
            <button
              type="button"
              onClick={() => setActiveTab('itinerary')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-lapis transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to route
            </button>
            <span className="text-xs text-ink-muted truncate">{activeTrip.title}</span>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto editorial-scroll pb-2 -mx-1 px-1">
            {tripCities.map((c, idx) => {
              const active = c.id === activeCity.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    selectCity(c.id, false);
                    setCategoryFilter('all');
                    setPinDropMode(false);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-ink text-paper border-ink'
                      : 'bg-ivory text-ink-secondary border-hairline hover:border-hairline-strong'
                  }`}
                >
                  {idx + 1}. {c.name}
                </button>
              );
            })}
          </div>

          <div className="mt-2">
            <h1 className="font-display text-2xl font-medium text-ink leading-tight">
              {activeCity.name}
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              {activeCity.country || 'Destination'} · {activeCity.nights} nights ·{' '}
              {formatCoordPair(activeCity.latitude, activeCity.longitude)}
            </p>
          </div>

          <textarea
            rows={2}
            maxLength={FIELD_LIMITS.cityNotesMax}
            value={activeCity.notes}
            placeholder={`Add overview notes for ${activeCity.name}...`}
            onChange={(e) => updateCity(activeCity.id, { notes: e.target.value })}
            className="mt-3 w-full px-3 py-2 text-xs bg-limestone/60 border border-hairline rounded-lg text-ink placeholder:text-ink-muted resize-none leading-relaxed"
          />
        </div>

        {/* Landmark Search & Quick Drop */}
        <div className="px-5 py-3.5 border-b border-hairline bg-limestone/45 space-y-2.5">
          <CitySearchInput
            kind="place"
            placeholder={`Search a place in ${activeCity.name}...`}
            nearLat={activeCity.latitude}
            nearLng={activeCity.longitude}
            showCuratedWhenEmpty={false}
            onSelect={handlePlaceSelect}
          />
          <button
            type="button"
            onClick={() => {
              setPinDropMode((v) => !v);
              setMobilePane('map');
            }}
            className={`w-full py-2 px-3 text-xs font-medium rounded-lg border transition-colors flex items-center justify-center gap-1.5 ${
              pinDropMode
                ? 'bg-lapis text-white border-lapis'
                : 'bg-ivory text-ink-secondary border-hairline-strong hover:text-ink'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {pinDropMode ? 'Cancel map drop mode' : 'Drop pin by clicking map'}
          </button>
        </div>

        {/* Category Filter Tabs */}
        {cityPins.length > 0 && (
          <div className="px-5 py-2.5 border-b border-hairline flex items-center gap-1.5 overflow-x-auto editorial-scroll">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-lapis-soft text-lapis'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              All ({cityPins.length})
            </button>
            {PIN_CATEGORIES.map((cat) => {
              const count = cityPins.filter((p) => p.category === cat).length;
              if (count === 0) return null;
              const active = categoryFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'bg-lapis-soft text-lapis' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {PIN_CATEGORY_META[cat].label} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Pins List & Editor */}
        <div className="flex-1 overflow-y-auto editorial-scroll px-5 py-4">
          {visiblePins.length === 0 ? (
            <div className="py-12 text-center">
              <MapPin className="w-7 h-7 text-ink-muted mx-auto mb-3" />
              <p className="font-display text-lg text-ink mb-1">No pinned places yet</p>
              <p className="text-sm text-ink-secondary max-w-xs mx-auto">
                Search for a landmark above or click anywhere on the map to drop your first pin in {activeCity.name}.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {visiblePins.map((pin, idx) => {
                const meta = PIN_CATEGORY_META[pin.category];
                const isSelected = selectedPin?.id === pin.id;
                return (
                  <div key={pin.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedPinId(isSelected ? null : pin.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-ivory border-lapis/50'
                          : 'bg-paper border-transparent hover:bg-ivory hover:border-hairline'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className="mt-0.5 w-6 h-6 rounded-full text-white font-mono text-[11px] font-semibold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: meta.color }}
                        >
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="text-sm font-semibold text-ink truncate">
                              {pin.title}
                            </h3>
                            <span className="text-xs font-mono tabular-nums text-ink-secondary shrink-0">
                              {pin.cost > 0 ? formatCurrency(pin.cost, pin.currency) : 'Free'}
                            </span>
                          </div>
                          <p className="text-[11px] text-ink-muted mt-0.5">
                            {meta.label} · Day {pin.dayNumber}
                          </p>
                          {pin.notes && !isSelected && (
                            <p className="text-xs text-ink-secondary mt-1.5 line-clamp-2 leading-relaxed">
                              {pin.notes}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>

                    <AnimatePresence>
                      {isSelected && (
                        <PinEditorPanel
                          pin={pin}
                          onClose={() => setSelectedPinId(null)}
                          onDelete={() => deletePin(pin.id)}
                        />
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right Full-Height City Map */}
      <main
        className={`flex-1 min-h-[380px] relative ${
          mobilePane === 'list' ? 'hidden lg:block' : 'block'
        }`}
      >
        <CityMap
          city={activeCity}
          pins={visiblePins}
          selectedPinId={selectedPinId}
          pinDropMode={pinDropMode}
          onTogglePinDropMode={() => setPinDropMode((v) => !v)}
          onMapDropPin={handleMapDropPin}
          onSelectPin={(id) => {
            setSelectedPinId(id);
            setMobilePane('list');
          }}
        />
      </main>
    </div>
  );
}
