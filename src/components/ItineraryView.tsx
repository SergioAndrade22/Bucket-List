import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bus,
  Car,
  ChevronDown,
  Compass,
  MapPin,
  Plane,
  Ship,
  TrainFront,
  Trash2,
} from 'lucide-react';
import { CURRENCIES, TRANSPORT_MODE_META } from '../data/catalog';
import { convertCurrency, formatCurrency } from '../lib/currency';
import { formatDistance, haversineKm } from '../lib/geo';
import { useTripStore } from '../store/useTripStore';
import {
  CURRENCY_CODES,
  FIELD_LIMITS,
  TRANSPORT_MODES,
  type CurrencyCode,
  type TransitLeg,
  type TransportMode,
} from '../types/travel';
import { CitySearchInput } from './CitySearchInput';
import { ItineraryMap } from './ItineraryMap';
import { TripSelector } from './TripSelector';

function ModeIcon({ mode, className }: { mode: TransportMode; className?: string }) {
  switch (mode) {
    case 'flight':
      return <Plane className={className} />;
    case 'train':
      return <TrainFront className={className} />;
    case 'drive':
      return <Car className={className} />;
    case 'ferry':
      return <Ship className={className} />;
    case 'bus':
      return <Bus className={className} />;
  }
}

interface LegRowProps {
  tripId: string;
  fromCityId: string;
  fromName: string;
  toCityId: string;
  toName: string;
  distanceKm: number;
  leg: TransitLeg | undefined;
  homeCurrency: CurrencyCode;
}

function TransitLegRow({
  tripId,
  fromCityId,
  fromName,
  toCityId,
  toName,
  distanceKm,
  leg,
  homeCurrency,
}: LegRowProps) {
  const upsertLegBetween = useTripStore((s) => s.upsertLegBetween);
  const setHoveredLegId = useTripStore((s) => s.setHoveredLegId);
  const [expanded, setExpanded] = useState(false);

  const mode = leg?.mode || (distanceKm < 650 ? 'train' : 'flight');
  const meta = TRANSPORT_MODE_META[mode];
  const cost = leg?.cost ?? 0;
  const currency = leg?.currency || homeCurrency;

  return (
    <div
      onMouseEnter={() => leg && setHoveredLegId(leg.id)}
      onMouseLeave={() => setHoveredLegId(null)}
      className="ml-4 pl-5 py-2.5 border-l border-dashed border-hairline-strong"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left min-w-0 group"
        >
          <span
            className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
            style={{ backgroundColor: `${meta.color}15`, color: meta.color }}
          >
            <ModeIcon mode={mode} className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-ink-secondary group-hover:text-ink transition-colors truncate">
              {meta.label} · {formatDistance(distanceKm)}
              {leg?.durationText ? ` · ${leg.durationText}` : ''}
            </p>
            {leg?.carrier && (
              <p className="text-[11px] text-ink-muted truncate">{leg.carrier}</p>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-ink-secondary hover:text-lapis transition-colors shrink-0"
        >
          <span>{cost > 0 ? formatCurrency(cost, currency) : 'Add fare'}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="mt-3 p-3 bg-ivory border border-hairline rounded-lg space-y-3">
              <p className="text-[11px] text-ink-muted">
                {fromName} to {toName}
              </p>

              {/* Transport mode selector */}
              <div className="flex flex-wrap gap-1.5">
                {TRANSPORT_MODES.map((m) => {
                  const active = mode === m;
                  const mMeta = TRANSPORT_MODE_META[m];
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        upsertLegBetween(tripId, fromCityId, toCityId, { mode: m })
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        active
                          ? 'bg-lapis text-white border-lapis'
                          : 'bg-paper text-ink-secondary border-hairline hover:border-hairline-strong hover:text-ink'
                      }`}
                    >
                      <ModeIcon mode={m} className="w-3 h-3" />
                      {mMeta.label}
                    </button>
                  );
                })}
              </div>

              {/* Cost & currency */}
              <div className="grid grid-cols-[1fr_92px] gap-2">
                <div>
                  <label className="block text-[11px] text-ink-muted mb-1">Fare / fuel cost</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={cost === 0 ? '' : cost}
                    placeholder="0"
                    onChange={(e) =>
                      upsertLegBetween(tripId, fromCityId, toCityId, {
                        cost: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-paper border border-hairline-strong rounded-md text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-ink-muted mb-1">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) =>
                      upsertLegBetween(tripId, fromCityId, toCityId, {
                        currency: e.target.value as CurrencyCode,
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink"
                  >
                    {CURRENCY_CODES.map((c) => (
                      <option key={c} value={c} title={CURRENCIES[c].name}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Carrier & duration */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-ink-muted mb-1">Carrier / route</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.carrierMax}
                    value={leg?.carrier || ''}
                    placeholder="e.g., Shinkansen"
                    onChange={(e) =>
                      upsertLegBetween(tripId, fromCityId, toCityId, {
                        carrier: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-ink-muted mb-1">Duration</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.durationTextMax}
                    value={leg?.durationText || ''}
                    placeholder="e.g., 2h 15m"
                    onChange={(e) =>
                      upsertLegBetween(tripId, fromCityId, toCityId, {
                        durationText: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-ink-muted mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.legNotesMax}
                  value={leg?.notes || ''}
                  placeholder="Seat tip, station transfer, or booking link..."
                  onChange={(e) =>
                    upsertLegBetween(tripId, fromCityId, toCityId, { notes: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ItineraryView() {
  const trips = useTripStore((s) => s.trips);
  const allCities = useTripStore((s) => s.cities);
  const allLegs = useTripStore((s) => s.legs);
  const allPins = useTripStore((s) => s.pins);
  const activeTripId = useTripStore((s) => s.activeTripId);
  const hoveredCityId = useTripStore((s) => s.hoveredCityId);
  const setHoveredCityId = useTripStore((s) => s.setHoveredCityId);
  const addCityToActiveTrip = useTripStore((s) => s.addCityToActiveTrip);
  const reorderCity = useTripStore((s) => s.reorderCity);
  const updateCity = useTripStore((s) => s.updateCity);
  const deleteCity = useTripStore((s) => s.deleteCity);
  const selectCity = useTripStore((s) => s.selectCity);
  const setActiveTab = useTripStore((s) => s.setActiveTab);
  const fxRates = useTripStore((s) => s.fxRates);
  const fxBase = useTripStore((s) => s.fxBase);

  const [mobilePane, setMobilePane] = useState<'list' | 'map'>('list');

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  const cities = useMemo(
    () =>
      allCities
        .filter((c) => c.tripId === activeTripId)
        .sort((a, b) => a.order - b.order),
    [allCities, activeTripId],
  );

  const legs = useMemo(
    () => allLegs.filter((l) => l.tripId === activeTripId),
    [allLegs, activeTripId],
  );

  const pins = useMemo(
    () => allPins.filter((p) => p.tripId === activeTripId),
    [allPins, activeTripId],
  );

  const totalNights = useMemo(
    () => cities.reduce((acc, c) => acc + (c.nights || 0), 0),
    [cities],
  );

  const estimatedTotal = useMemo(() => {
    if (!activeTrip) return 0;
    const legSum = legs.reduce(
      (sum, l) => sum + convertCurrency(l.cost, l.currency, activeTrip.homeCurrency, fxRates, fxBase),
      0,
    );
    const pinSum = pins.reduce(
      (sum, p) => sum + convertCurrency(p.cost, p.currency, activeTrip.homeCurrency, fxRates, fxBase),
      0,
    );
    return legSum + pinSum;
  }, [activeTrip, legs, pins, fxRates, fxBase]);

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {/* Mobile List / Map Switcher */}
      <div className="lg:hidden px-4 py-2 bg-paper border-b border-hairline flex items-center justify-center shrink-0">
        <div className="inline-flex p-1 bg-limestone rounded-lg w-full max-w-xs">
          <button
            type="button"
            onClick={() => setMobilePane('list')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mobilePane === 'list' ? 'bg-ivory text-ink shadow-xs' : 'text-ink-muted'
            }`}
          >
            Itinerary ({cities.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('map')}
            className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
              mobilePane === 'map' ? 'bg-ivory text-ink shadow-xs' : 'text-ink-muted'
            }`}
          >
            Route Map
          </button>
        </div>
      </div>

      {/* Left Sidebar Rail */}
      <aside
        className={`w-full lg:w-[400px] xl:w-[430px] shrink-0 bg-paper border-r border-hairline flex flex-col min-h-0 ${
          mobilePane === 'map' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <TripSelector />

        {activeTrip && (
          <div className="px-5 py-3.5 border-b border-hairline bg-limestone/45">
            <CitySearchInput
              kind="city"
              placeholder="Search and add a city..."
              onSelect={(place) => addCityToActiveTrip(place)}
            />
          </div>
        )}

        <div className="flex-1 overflow-y-auto editorial-scroll px-5 py-4">
          {!activeTrip ? (
            <div className="py-12 text-center">
              <Compass className="w-8 h-8 text-ink-muted mx-auto mb-3" />
              <p className="font-display text-lg text-ink mb-1">Start a new journal</p>
              <p className="text-sm text-ink-secondary">
                Create a trip folio above to plot cities, transport legs, and city pins.
              </p>
            </div>
          ) : cities.length === 0 ? (
            <div className="py-12 text-center">
              <MapPin className="w-7 h-7 text-lapis mx-auto mb-3" />
              <p className="font-display text-lg text-ink mb-1">No cities added yet</p>
              <p className="text-sm text-ink-secondary max-w-xs mx-auto">
                Search for a destination above to place your first pin on the route map.
              </p>
            </div>
          ) : (
            <div className="space-y-0.5">
              {cities.map((city, idx) => {
                const pinCount = pins.filter((p) => p.cityId === city.id).length;
                const isHovered = hoveredCityId === city.id;
                const nextCity = cities[idx + 1];
                const connectingLeg = nextCity
                  ? legs.find(
                      (l) => l.fromCityId === city.id && l.toCityId === nextCity.id,
                    )
                  : undefined;

                return (
                  <div key={city.id}>
                    <motion.div
                      layout="position"
                      transition={{ duration: 0.2 }}
                      onMouseEnter={() => setHoveredCityId(city.id)}
                      onMouseLeave={() => setHoveredCityId(null)}
                      className={`group rounded-xl p-3 border transition-colors ${
                        isHovered
                          ? 'bg-ivory border-lapis/40'
                          : 'bg-paper border-transparent hover:bg-ivory hover:border-hairline'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 w-7 h-7 rounded-full bg-ink text-paper font-mono text-[11px] font-semibold flex items-center justify-center shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => selectCity(city.id, true)}
                              className="text-left min-w-0 flex-1 group/btn"
                            >
                              <h3 className="font-display text-[17px] font-medium text-ink leading-tight truncate group-hover/btn:text-lapis transition-colors">
                                {city.name}
                              </h3>
                              <p className="text-xs text-ink-muted truncate mt-0.5">
                                {city.country || 'Destination'} · {pinCount}{' '}
                                {pinCount === 1 ? 'pin' : 'pins'}
                              </p>
                            </button>

                            <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => reorderCity(city.id, 'up')}
                                aria-label={`Move ${city.name} earlier`}
                                className="p-1 rounded text-ink-muted hover:text-ink hover:bg-limestone disabled:opacity-25 transition-colors"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === cities.length - 1}
                                onClick={() => reorderCity(city.id, 'down')}
                                aria-label={`Move ${city.name} later`}
                                className="p-1 rounded text-ink-muted hover:text-ink hover:bg-limestone disabled:opacity-25 transition-colors"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCity(city.id)}
                                aria-label={`Remove ${city.name}`}
                                className="p-1 rounded text-ink-muted hover:text-oxblood hover:bg-oxblood-soft transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                              <input
                                type="number"
                                min={0}
                                max={365}
                                value={city.nights}
                                onChange={(e) =>
                                  updateCity(city.id, {
                                    nights: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-12 px-1.5 py-0.5 text-center text-xs font-mono tabular-nums bg-limestone/70 border border-hairline rounded text-ink"
                              />
                              <span>nights</span>
                            </label>

                            <button
                              type="button"
                              onClick={() => selectCity(city.id, true)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-lapis hover:underline whitespace-nowrap"
                            >
                              Explore city
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.div>

                    {nextCity && activeTrip && (
                      <TransitLegRow
                        tripId={activeTrip.id}
                        fromCityId={city.id}
                        fromName={city.name}
                        toCityId={nextCity.id}
                        toName={nextCity.name}
                        distanceKm={haversineKm(
                          city.latitude,
                          city.longitude,
                          nextCity.latitude,
                          nextCity.longitude,
                        )}
                        leg={connectingLeg}
                        homeCurrency={activeTrip.homeCurrency}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Quiet Trip Summary Footer */}
        {activeTrip && (
          <div className="shrink-0 px-5 py-3 bg-limestone/60 border-t border-hairline flex items-center justify-between gap-3">
            <div className="text-xs text-ink-secondary tabular-nums">
              <span className="font-medium text-ink">{cities.length}</span>{' '}
              {cities.length === 1 ? 'city' : 'cities'} ·{' '}
              <span className="font-medium text-ink">{totalNights}</span> nights
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('budget')}
              className="text-xs font-mono font-medium tabular-nums text-lapis hover:underline whitespace-nowrap"
            >
              Est. {formatCurrency(estimatedTotal, activeTrip.homeCurrency)} →
            </button>
          </div>
        )}
      </aside>

      {/* Right Full-Height MapLibre Canvas */}
      <main
        className={`flex-1 min-h-[380px] relative ${
          mobilePane === 'list' ? 'hidden lg:block' : 'block'
        }`}
      >
        <ItineraryMap
          cities={cities}
          legs={legs}
          homeCurrency={activeTrip?.homeCurrency || 'USD'}
          onCityClick={(cityId) => selectCity(cityId, true)}
        />
      </main>
    </div>
  );
}
