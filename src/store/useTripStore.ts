import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { FALLBACK_RATES_USD, createStarterDataset } from '../data/catalog';
import { haversineKm } from '../lib/geo';
import {
  clampCost,
  clampInt,
  clampLat,
  clampLng,
  clampText,
  createEntityId,
  normalizeCurrency,
  normalizeMapStyle,
  normalizePinCategory,
  normalizeTransportMode,
  sanitizeCategoryCaps,
} from '../lib/validation';
import {
  CURRENCY_CODES,
  FIELD_LIMITS,
  type ActiveTab,
  type BudgetCategory,
  type CategoryCaps,
  type CityPin,
  type CityStop,
  type CurrencyCode,
  type GeocodeResult,
  type MapStyleId,
  type PinCategory,
  type ToastMessage,
  type TransitLeg,
  type TransportMode,
  type TravelDataset,
  type Trip,
} from '../types/travel';

export interface CloudSyncAdapter {
  onTripSave: (trip: Trip, isNew: boolean) => void;
  onTripDelete: (tripId: string) => void;
  onCitySave: (city: CityStop, isNew: boolean) => void;
  onCityDelete: (tripId: string, cityId: string) => void;
  onLegSave: (leg: TransitLeg) => void;
  onLegDelete: (tripId: string, legId: string) => void;
  onPinSave: (pin: CityPin, isNew: boolean) => void;
  onPinDelete: (tripId: string, pinId: string) => void;
}

let cloudAdapter: CloudSyncAdapter | null = null;
export function registerCloudSyncAdapter(adapter: CloudSyncAdapter | null): void {
  cloudAdapter = adapter;
}

function defaultModeForPair(a: CityStop, b: CityStop): TransportMode {
  const km = haversineKm(a.latitude, a.longitude, b.latitude, b.longitude);
  return km < 650 ? 'train' : 'flight';
}

function makeLeg(
  tripId: string,
  fromCity: CityStop,
  toCity: CityStop,
  currency: CurrencyCode,
): TransitLeg {
  return {
    id: createEntityId('leg'),
    tripId,
    fromCityId: fromCity.id,
    toCityId: toCity.id,
    mode: defaultModeForPair(fromCity, toCity),
    cost: 0,
    currency,
    durationText: '',
    carrier: '',
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

interface TripStoreState {
  trips: Trip[];
  cities: CityStop[];
  legs: TransitLeg[];
  pins: CityPin[];

  activeTripId: string | null;
  activeCityId: string | null;
  activeTab: ActiveTab;
  selectedPinId: string | null;
  hoveredCityId: string | null;
  hoveredLegId: string | null;
  mapStyle: MapStyleId;

  // FX Rates state
  fxBase: CurrencyCode;
  fxRates: Record<string, number>;
  fxUpdatedAt: string;
  fxSource: 'live' | 'fallback';
  fxLoading: boolean;

  // Budget UI filters
  budgetCategoryFilter: BudgetCategory | 'all';
  budgetCityFilter: string;
  budgetSort: 'amount-desc' | 'amount-asc' | 'category' | 'title';

  // Transient UI state
  toasts: ToastMessage[];
  cloudActive: boolean;

  // Navigation
  setActiveTab: (tab: ActiveTab) => void;
  setMapStyle: (style: MapStyleId) => void;
  selectTrip: (tripId: string) => void;
  selectCity: (cityId: string, switchToCityTab?: boolean) => void;
  setSelectedPinId: (pinId: string | null) => void;
  setHoveredCityId: (cityId: string | null) => void;
  setHoveredLegId: (legId: string | null) => void;

  // Budget filters
  setBudgetCategoryFilter: (cat: BudgetCategory | 'all') => void;
  setBudgetCityFilter: (cityId: string) => void;
  setBudgetSort: (sort: TripStoreState['budgetSort']) => void;

  // Trips CRUD
  createTrip: (input: {
    title: string;
    description?: string;
    homeCurrency: CurrencyCode;
    totalBudgetCap?: number;
    startDate?: string;
    endDate?: string;
  }) => Trip;
  updateTrip: (tripId: string, patch: Partial<Omit<Trip, 'id' | 'createdAt'>>) => void;
  deleteTrip: (tripId: string) => void;

  // Cities CRUD
  addCityToActiveTrip: (place: GeocodeResult) => CityStop | null;
  reorderCity: (cityId: string, direction: 'up' | 'down') => void;
  updateCity: (cityId: string, patch: Partial<Omit<CityStop, 'id' | 'tripId' | 'createdAt'>>) => void;
  deleteCity: (cityId: string) => void;

  // Transit Legs CRUD
  upsertLegBetween: (
    tripId: string,
    fromCityId: string,
    toCityId: string,
    patch: Partial<Omit<TransitLeg, 'id' | 'tripId' | 'fromCityId' | 'toCityId'>>,
  ) => void;
  updateLeg: (legId: string, patch: Partial<Omit<TransitLeg, 'id' | 'tripId' | 'fromCityId' | 'toCityId'>>) => void;

  // City Pins CRUD
  addPin: (input: {
    cityId: string;
    title: string;
    category: PinCategory;
    latitude: number;
    longitude: number;
    address?: string;
    notes?: string;
    cost?: number;
    currency?: CurrencyCode;
    dayNumber?: number;
  }) => CityPin | null;
  updatePin: (pinId: string, patch: Partial<Omit<CityPin, 'id' | 'tripId' | 'cityId' | 'createdAt'>>) => void;
  deletePin: (pinId: string) => void;

  // FX
  fetchFxRates: (base: CurrencyCode) => Promise<void>;

  // Cloud hydration (never triggers outbound writes)
  setCloudActive: (active: boolean) => void;
  applyCloudTrips: (trips: Trip[]) => void;
  applyCloudTripDetails: (
    tripId: string,
    cities: CityStop[],
    legs: TransitLeg[],
    pins: CityPin[],
  ) => void;

  // Dataset helpers
  getLocalDataset: () => TravelDataset;
  resetToSample: () => void;

  // Toasts
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const initialSeed = createStarterDataset();

export const useTripStore = create<TripStoreState>()(
  persist(
    (set, get) => ({
      trips: initialSeed.trips,
      cities: initialSeed.cities,
      legs: initialSeed.legs,
      pins: initialSeed.pins,

      activeTripId: initialSeed.trips[0]?.id ?? null,
      activeCityId: initialSeed.cities[0]?.id ?? null,
      activeTab: 'itinerary',
      selectedPinId: null,
      hoveredCityId: null,
      hoveredLegId: null,
      mapStyle: 'positron',

      fxBase: 'USD',
      fxRates: { ...FALLBACK_RATES_USD },
      fxUpdatedAt: 'Baseline rates',
      fxSource: 'fallback',
      fxLoading: false,

      budgetCategoryFilter: 'all',
      budgetCityFilter: 'all',
      budgetSort: 'amount-desc',

      toasts: [],
      cloudActive: false,

      setActiveTab: (tab) => {
        const state = get();
        if (tab === 'city' && state.activeTripId) {
          const tripCities = state.cities
            .filter((c) => c.tripId === state.activeTripId)
            .sort((a, b) => a.order - b.order);
          const hasValidCity = tripCities.some((c) => c.id === state.activeCityId);
          set({
            activeTab: tab,
            activeCityId: hasValidCity ? state.activeCityId : (tripCities[0]?.id ?? null),
            selectedPinId: null,
          });
          return;
        }
        set({ activeTab: tab, selectedPinId: null });
      },

      setMapStyle: (style) => {
        const normalized = normalizeMapStyle(style);
        set({ mapStyle: normalized });
        const { activeTripId, trips } = get();
        if (activeTripId) {
          const trip = trips.find((t) => t.id === activeTripId);
          if (trip && trip.mapStyle !== normalized) {
            get().updateTrip(activeTripId, { mapStyle: normalized });
          }
        }
      },

      selectTrip: (tripId) => {
        const state = get();
        const trip = state.trips.find((t) => t.id === tripId);
        if (!trip) return;
        const firstCity = state.cities
          .filter((c) => c.tripId === tripId)
          .sort((a, b) => a.order - b.order)[0];
        set({
          activeTripId: tripId,
          activeCityId: firstCity?.id ?? null,
          selectedPinId: null,
          hoveredCityId: null,
          hoveredLegId: null,
          mapStyle: trip.mapStyle || 'positron',
          budgetCategoryFilter: 'all',
          budgetCityFilter: 'all',
        });
      },

      selectCity: (cityId, switchToCityTab = false) => {
        set((state) => ({
          activeCityId: cityId,
          selectedPinId: null,
          activeTab: switchToCityTab ? 'city' : state.activeTab,
        }));
      },

      setSelectedPinId: (pinId) => set({ selectedPinId: pinId }),
      setHoveredCityId: (cityId) => set({ hoveredCityId: cityId }),
      setHoveredLegId: (legId) => set({ hoveredLegId: legId }),

      setBudgetCategoryFilter: (cat) => set({ budgetCategoryFilter: cat }),
      setBudgetCityFilter: (cityId) => set({ budgetCityFilter: cityId }),
      setBudgetSort: (sort) => set({ budgetSort: sort }),

      createTrip: (input) => {
        const now = new Date().toISOString();
        const trip: Trip = {
          id: createEntityId('trip'),
          title: clampText(input.title, FIELD_LIMITS.tripTitleMax) || 'New Trip',
          description: clampText(input.description, FIELD_LIMITS.tripDescriptionMax),
          homeCurrency: normalizeCurrency(input.homeCurrency, 'USD'),
          totalBudgetCap: clampCost(input.totalBudgetCap ?? 0),
          categoryCaps: {},
          startDate: clampText(input.startDate, FIELD_LIMITS.dateMax),
          endDate: clampText(input.endDate, FIELD_LIMITS.dateMax),
          mapStyle: get().mapStyle,
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          trips: [...state.trips, trip],
          activeTripId: trip.id,
          activeCityId: null,
          activeTab: 'itinerary',
          selectedPinId: null,
        }));
        cloudAdapter?.onTripSave(trip, true);
        get().pushToast(`Created "${trip.title}"`, 'success');
        return trip;
      },

      updateTrip: (tripId, patch) => {
        let updated: Trip | null = null;
        set((state) => ({
          trips: state.trips.map((t) => {
            if (t.id !== tripId) return t;
            const next: Trip = {
              ...t,
              title: patch.title !== undefined ? clampText(patch.title, FIELD_LIMITS.tripTitleMax) || t.title : t.title,
              description: patch.description !== undefined ? clampText(patch.description, FIELD_LIMITS.tripDescriptionMax) : t.description,
              homeCurrency: patch.homeCurrency !== undefined ? normalizeCurrency(patch.homeCurrency, t.homeCurrency) : t.homeCurrency,
              totalBudgetCap: patch.totalBudgetCap !== undefined ? clampCost(patch.totalBudgetCap) : t.totalBudgetCap,
              categoryCaps: patch.categoryCaps !== undefined ? sanitizeCategoryCaps(patch.categoryCaps as CategoryCaps) : t.categoryCaps,
              startDate: patch.startDate !== undefined ? clampText(patch.startDate, FIELD_LIMITS.dateMax) : t.startDate,
              endDate: patch.endDate !== undefined ? clampText(patch.endDate, FIELD_LIMITS.dateMax) : t.endDate,
              mapStyle: patch.mapStyle !== undefined ? normalizeMapStyle(patch.mapStyle) : t.mapStyle,
              updatedAt: new Date().toISOString(),
            };
            updated = next;
            return next;
          }),
        }));
        if (updated) {
          cloudAdapter?.onTripSave(updated, false);
        }
      },

      deleteTrip: (tripId) => {
        const target = get().trips.find((t) => t.id === tripId);
        set((state) => {
          const remainingTrips = state.trips.filter((t) => t.id !== tripId);
          const remainingCities = state.cities.filter((c) => c.tripId !== tripId);
          const remainingLegs = state.legs.filter((l) => l.tripId !== tripId);
          const remainingPins = state.pins.filter((p) => p.tripId !== tripId);
          const nextTripId =
            state.activeTripId === tripId ? (remainingTrips[0]?.id ?? null) : state.activeTripId;
          const nextCityId =
            nextTripId
              ? (remainingCities
                  .filter((c) => c.tripId === nextTripId)
                  .sort((a, b) => a.order - b.order)[0]?.id ?? null)
              : null;
          return {
            trips: remainingTrips,
            cities: remainingCities,
            legs: remainingLegs,
            pins: remainingPins,
            activeTripId: nextTripId,
            activeCityId: state.activeTripId === tripId ? nextCityId : state.activeCityId,
            selectedPinId: null,
          };
        });
        cloudAdapter?.onTripDelete(tripId);
        if (target) {
          get().pushToast(`Removed "${target.title}"`, 'info');
        }
      },

      addCityToActiveTrip: (place) => {
        const state = get();
        const trip = state.trips.find((t) => t.id === state.activeTripId);
        if (!trip) return null;

        const existingTripCities = state.cities
          .filter((c) => c.tripId === trip.id)
          .sort((a, b) => a.order - b.order);

        const now = new Date().toISOString();
        const newCity: CityStop = {
          id: createEntityId('city'),
          tripId: trip.id,
          name: clampText(place.name, FIELD_LIMITS.cityNameMax) || 'City',
          country: clampText(place.country, FIELD_LIMITS.countryMax),
          latitude: clampLat(place.latitude),
          longitude: clampLng(place.longitude),
          order: existingTripCities.length,
          nights: 2,
          arrivalDate: '',
          notes: '',
          createdAt: now,
          updatedAt: now,
        };

        const prevCity = existingTripCities[existingTripCities.length - 1];
        const newLeg = prevCity ? makeLeg(trip.id, prevCity, newCity, trip.homeCurrency) : null;

        set((s) => ({
          cities: [...s.cities, newCity],
          legs: newLeg ? [...s.legs, newLeg] : s.legs,
          activeCityId: s.activeCityId || newCity.id,
        }));

        cloudAdapter?.onCitySave(newCity, true);
        if (newLeg) cloudAdapter?.onLegSave(newLeg);
        get().pushToast(`Added ${newCity.name} to route`, 'success');
        return newCity;
      },

      reorderCity: (cityId, direction) => {
        const state = get();
        const city = state.cities.find((c) => c.id === cityId);
        if (!city) return;
        const ordered = state.cities
          .filter((c) => c.tripId === city.tripId)
          .sort((a, b) => a.order - b.order);
        const idx = ordered.findIndex((c) => c.id === cityId);
        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;

        const nextOrdered = [...ordered];
        const [moved] = nextOrdered.splice(idx, 1);
        nextOrdered.splice(swapIdx, 0, moved);

        const now = new Date().toISOString();
        const updatedCities = nextOrdered.map((c, i) => ({
          ...c,
          order: i,
          updatedAt: now,
        }));

        const trip = state.trips.find((t) => t.id === city.tripId);
        const homeCurrency = trip?.homeCurrency || 'USD';
        const existingLegs = state.legs.filter((l) => l.tripId === city.tripId);
        const legsByPair = new Map<string, TransitLeg>();
        for (const l of existingLegs) {
          legsByPair.set(`${l.fromCityId}->${l.toCityId}`, l);
        }

        const nextLegsForTrip: TransitLeg[] = [];
        const createdLegs: TransitLeg[] = [];
        const keptLegIds = new Set<string>();

        for (let i = 0; i < updatedCities.length - 1; i++) {
          const from = updatedCities[i];
          const to = updatedCities[i + 1];
          const direct = legsByPair.get(`${from.id}->${to.id}`);
          const reverse = legsByPair.get(`${to.id}->${from.id}`);
          if (direct) {
            nextLegsForTrip.push(direct);
            keptLegIds.add(direct.id);
          } else if (reverse) {
            const flipped: TransitLeg = {
              ...reverse,
              fromCityId: from.id,
              toCityId: to.id,
              updatedAt: now,
            };
            nextLegsForTrip.push(flipped);
            keptLegIds.add(flipped.id);
            createdLegs.push(flipped);
          } else {
            const fresh = makeLeg(city.tripId, from, to, homeCurrency);
            nextLegsForTrip.push(fresh);
            createdLegs.push(fresh);
          }
        }

        const removedLegs = existingLegs.filter((l) => !keptLegIds.has(l.id));
        const orderMap = new Map(updatedCities.map((c) => [c.id, c]));

        set((s) => ({
          cities: s.cities.map((c) => orderMap.get(c.id) || c),
          legs: [...s.legs.filter((l) => l.tripId !== city.tripId), ...nextLegsForTrip],
        }));

        updatedCities.forEach((c) => cloudAdapter?.onCitySave(c, false));
        createdLegs.forEach((l) => cloudAdapter?.onLegSave(l));
        removedLegs.forEach((l) => cloudAdapter?.onLegDelete(city.tripId, l.id));
      },

      updateCity: (cityId, patch) => {
        let updated: CityStop | null = null;
        set((state) => ({
          cities: state.cities.map((c) => {
            if (c.id !== cityId) return c;
            const next: CityStop = {
              ...c,
              name: patch.name !== undefined ? clampText(patch.name, FIELD_LIMITS.cityNameMax) || c.name : c.name,
              country: patch.country !== undefined ? clampText(patch.country, FIELD_LIMITS.countryMax) : c.country,
              nights: patch.nights !== undefined ? clampInt(patch.nights, 0, FIELD_LIMITS.maxNights, c.nights) : c.nights,
              arrivalDate: patch.arrivalDate !== undefined ? clampText(patch.arrivalDate, FIELD_LIMITS.dateMax) : c.arrivalDate,
              notes: patch.notes !== undefined ? clampText(patch.notes, FIELD_LIMITS.cityNotesMax) : c.notes,
              order: patch.order !== undefined ? clampInt(patch.order, 0, 500, c.order) : c.order,
              updatedAt: new Date().toISOString(),
            };
            updated = next;
            return next;
          }),
        }));
        if (updated) {
          cloudAdapter?.onCitySave(updated, false);
        }
      },

      deleteCity: (cityId) => {
        const state = get();
        const target = state.cities.find((c) => c.id === cityId);
        if (!target) return;

        const remainingTripCities = state.cities
          .filter((c) => c.tripId === target.tripId && c.id !== cityId)
          .sort((a, b) => a.order - b.order)
          .map((c, idx) => ({ ...c, order: idx, updatedAt: new Date().toISOString() }));

        const trip = state.trips.find((t) => t.id === target.tripId);
        const removedLegs = state.legs.filter(
          (l) => l.tripId === target.tripId && (l.fromCityId === cityId || l.toCityId === cityId),
        );
        const removedPins = state.pins.filter((p) => p.cityId === cityId);

        const keptLegs = state.legs.filter(
          (l) => !(l.tripId === target.tripId && (l.fromCityId === cityId || l.toCityId === cityId)),
        );
        const addedLegs: TransitLeg[] = [];
        for (let i = 0; i < remainingTripCities.length - 1; i++) {
          const from = remainingTripCities[i];
          const to = remainingTripCities[i + 1];
          const exists = keptLegs.some(
            (l) => l.tripId === target.tripId && l.fromCityId === from.id && l.toCityId === to.id,
          );
          if (!exists) {
            const bridge = makeLeg(target.tripId, from, to, trip?.homeCurrency || 'USD');
            keptLegs.push(bridge);
            addedLegs.push(bridge);
          }
        }

        const updatedCityMap = new Map(remainingTripCities.map((c) => [c.id, c]));

        set((s) => ({
          cities: s.cities
            .filter((c) => c.id !== cityId)
            .map((c) => updatedCityMap.get(c.id) || c),
          legs: keptLegs,
          pins: s.pins.filter((p) => p.cityId !== cityId),
          activeCityId:
            s.activeCityId === cityId ? (remainingTripCities[0]?.id ?? null) : s.activeCityId,
          selectedPinId: null,
        }));

        cloudAdapter?.onCityDelete(target.tripId, cityId);
        remainingTripCities.forEach((c) => cloudAdapter?.onCitySave(c, false));
        removedLegs.forEach((l) => cloudAdapter?.onLegDelete(target.tripId, l.id));
        addedLegs.forEach((l) => cloudAdapter?.onLegSave(l));
        removedPins.forEach((p) => cloudAdapter?.onPinDelete(target.tripId, p.id));
        get().pushToast(`Removed ${target.name}`, 'info');
      },

      upsertLegBetween: (tripId, fromCityId, toCityId, patch) => {
        const state = get();
        const existing = state.legs.find(
          (l) => l.tripId === tripId && l.fromCityId === fromCityId && l.toCityId === toCityId,
        );
        if (existing) {
          get().updateLeg(existing.id, patch);
          return;
        }
        const trip = state.trips.find((t) => t.id === tripId);
        const leg: TransitLeg = {
          id: createEntityId('leg'),
          tripId,
          fromCityId,
          toCityId,
          mode: normalizeTransportMode(patch.mode ?? 'train'),
          cost: clampCost(patch.cost ?? 0),
          currency: normalizeCurrency(patch.currency, trip?.homeCurrency || 'USD'),
          durationText: clampText(patch.durationText, FIELD_LIMITS.durationTextMax),
          carrier: clampText(patch.carrier, FIELD_LIMITS.carrierMax),
          notes: clampText(patch.notes, FIELD_LIMITS.legNotesMax),
          updatedAt: new Date().toISOString(),
        };
        set((s) => ({ legs: [...s.legs, leg] }));
        cloudAdapter?.onLegSave(leg);
      },

      updateLeg: (legId, patch) => {
        let updated: TransitLeg | null = null;
        set((state) => ({
          legs: state.legs.map((l) => {
            if (l.id !== legId) return l;
            const next: TransitLeg = {
              ...l,
              mode: patch.mode !== undefined ? normalizeTransportMode(patch.mode) : l.mode,
              cost: patch.cost !== undefined ? clampCost(patch.cost) : l.cost,
              currency: patch.currency !== undefined ? normalizeCurrency(patch.currency, l.currency) : l.currency,
              durationText: patch.durationText !== undefined ? clampText(patch.durationText, FIELD_LIMITS.durationTextMax) : l.durationText,
              carrier: patch.carrier !== undefined ? clampText(patch.carrier, FIELD_LIMITS.carrierMax) : l.carrier,
              notes: patch.notes !== undefined ? clampText(patch.notes, FIELD_LIMITS.legNotesMax) : l.notes,
              updatedAt: new Date().toISOString(),
            };
            updated = next;
            return next;
          }),
        }));
        if (updated) {
          cloudAdapter?.onLegSave(updated);
        }
      },

      addPin: (input) => {
        const state = get();
        const city = state.cities.find((c) => c.id === input.cityId);
        if (!city) return null;
        const trip = state.trips.find((t) => t.id === city.tripId);
        const now = new Date().toISOString();
        const pin: CityPin = {
          id: createEntityId('pin'),
          tripId: city.tripId,
          cityId: city.id,
          title: clampText(input.title, FIELD_LIMITS.pinTitleMax) || 'Pinned Place',
          category: normalizePinCategory(input.category),
          latitude: clampLat(input.latitude),
          longitude: clampLng(input.longitude),
          address: clampText(input.address, FIELD_LIMITS.addressMax),
          notes: clampText(input.notes, FIELD_LIMITS.pinNotesMax),
          cost: clampCost(input.cost ?? 0),
          currency: normalizeCurrency(input.currency, trip?.homeCurrency || 'USD'),
          dayNumber: clampInt(input.dayNumber ?? 1, 1, FIELD_LIMITS.maxDayNumber, 1),
          createdAt: now,
          updatedAt: now,
        };
        set((s) => ({
          pins: [...s.pins, pin],
          selectedPinId: pin.id,
        }));
        cloudAdapter?.onPinSave(pin, true);
        get().pushToast(`Pinned "${pin.title}"`, 'success');
        return pin;
      },

      updatePin: (pinId, patch) => {
        let updated: CityPin | null = null;
        set((state) => ({
          pins: state.pins.map((p) => {
            if (p.id !== pinId) return p;
            const next: CityPin = {
              ...p,
              title: patch.title !== undefined ? clampText(patch.title, FIELD_LIMITS.pinTitleMax) || p.title : p.title,
              category: patch.category !== undefined ? normalizePinCategory(patch.category) : p.category,
              latitude: patch.latitude !== undefined ? clampLat(patch.latitude) : p.latitude,
              longitude: patch.longitude !== undefined ? clampLng(patch.longitude) : p.longitude,
              address: patch.address !== undefined ? clampText(patch.address, FIELD_LIMITS.addressMax) : p.address,
              notes: patch.notes !== undefined ? clampText(patch.notes, FIELD_LIMITS.pinNotesMax) : p.notes,
              cost: patch.cost !== undefined ? clampCost(patch.cost) : p.cost,
              currency: patch.currency !== undefined ? normalizeCurrency(patch.currency, p.currency) : p.currency,
              dayNumber: patch.dayNumber !== undefined ? clampInt(patch.dayNumber, 1, FIELD_LIMITS.maxDayNumber, p.dayNumber) : p.dayNumber,
              updatedAt: new Date().toISOString(),
            };
            updated = next;
            return next;
          }),
        }));
        if (updated) {
          cloudAdapter?.onPinSave(updated, false);
        }
      },

      deletePin: (pinId) => {
        const target = get().pins.find((p) => p.id === pinId);
        if (!target) return;
        set((s) => ({
          pins: s.pins.filter((p) => p.id !== pinId),
          selectedPinId: s.selectedPinId === pinId ? null : s.selectedPinId,
        }));
        cloudAdapter?.onPinDelete(target.tripId, pinId);
        get().pushToast(`Removed "${target.title}"`, 'info');
      },

      fetchFxRates: async (base) => {
        const normalized = normalizeCurrency(base, 'USD');
        set({ fxLoading: true });
        const symbols = CURRENCY_CODES.filter((code) => code !== normalized).join(',');
        try {
          const res = await fetch(
            `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(normalized)}&symbols=${encodeURIComponent(symbols)}`,
            {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(5000),
            },
          );
          if (!res.ok) throw new Error('FX unavailable');
          const data = (await res.json()) as {
            base?: string;
            date?: string;
            rates?: Record<string, number>;
          };
          if (data?.rates && typeof data.rates === 'object') {
            set({
              fxBase: normalized,
              fxRates: { ...data.rates, [normalized]: 1 },
              fxUpdatedAt: data.date || new Date().toISOString().slice(0, 10),
              fxSource: 'live',
              fxLoading: false,
            });
            return;
          }
          throw new Error('Malformed FX payload');
        } catch {
          set({
            fxBase: 'USD',
            fxRates: { ...FALLBACK_RATES_USD },
            fxUpdatedAt: 'Baseline rates',
            fxSource: 'fallback',
            fxLoading: false,
          });
        }
      },

      setCloudActive: (active) => set({ cloudActive: active }),

      applyCloudTrips: (trips) => {
        set((state) => {
          const nextActiveTripId =
            state.activeTripId && trips.some((t) => t.id === state.activeTripId)
              ? state.activeTripId
              : (trips[0]?.id ?? null);
          const tripIds = new Set(trips.map((t) => t.id));
          return {
            trips,
            cities: state.cities.filter((c) => tripIds.has(c.tripId)),
            legs: state.legs.filter((l) => tripIds.has(l.tripId)),
            pins: state.pins.filter((p) => tripIds.has(p.tripId)),
            activeTripId: nextActiveTripId,
          };
        });
      },

      applyCloudTripDetails: (tripId, cities, legs, pins) => {
        set((state) => {
          const otherCities = state.cities.filter((c) => c.tripId !== tripId);
          const otherLegs = state.legs.filter((l) => l.tripId !== tripId);
          const otherPins = state.pins.filter((p) => p.tripId !== tripId);
          const nextActiveCityId =
            state.activeTripId === tripId
              ? state.activeCityId && cities.some((c) => c.id === state.activeCityId)
                ? state.activeCityId
                : (cities[0]?.id ?? null)
              : state.activeCityId;
          return {
            cities: [...otherCities, ...cities],
            legs: [...otherLegs, ...legs],
            pins: [...otherPins, ...pins],
            activeCityId: nextActiveCityId,
          };
        });
      },

      getLocalDataset: () => {
        const s = get();
        return { trips: s.trips, cities: s.cities, legs: s.legs, pins: s.pins };
      },

      resetToSample: () => {
        const sample = createStarterDataset();
        set({
          trips: sample.trips,
          cities: sample.cities,
          legs: sample.legs,
          pins: sample.pins,
          activeTripId: sample.trips[0]?.id ?? null,
          activeCityId: sample.cities[0]?.id ?? null,
          activeTab: 'itinerary',
          selectedPinId: null,
        });
        get().pushToast('Restored sample travel folios', 'info');
      },

      pushToast: (message, tone = 'info') => {
        const id = createEntityId('toast');
        set((s) => ({
          toasts: [...s.toasts.slice(-2), { id, message, tone }],
        }));
        setTimeout(() => {
          get().dismissToast(id);
        }, 3200);
      },

      dismissToast: (id) =>
        set((s) => ({
          toasts: s.toasts.filter((t) => t.id !== id),
        })),
    }),
    {
      name: 'bucket-list-store-v1',
      partialize: (state) => ({
        trips: state.trips,
        cities: state.cities,
        legs: state.legs,
        pins: state.pins,
        activeTripId: state.activeTripId,
        activeCityId: state.activeCityId,
        mapStyle: state.mapStyle,
        fxBase: state.fxBase,
        fxRates: state.fxRates,
        fxUpdatedAt: state.fxUpdatedAt,
        fxSource: state.fxSource,
      }),
    },
  ),
);
