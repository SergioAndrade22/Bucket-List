export type CurrencyCode =
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'JPY'
  | 'CHF'
  | 'CAD'
  | 'AUD'
  | 'MXN'
  | 'THB'
  | 'KRW'
  | 'BRL'
  | 'SGD';

export type TransportMode = 'flight' | 'train' | 'drive' | 'ferry' | 'bus';

export type PinCategory =
  | 'stay'
  | 'food'
  | 'sightseeing'
  | 'activity'
  | 'shopping'
  | 'transit'
  | 'other';

export type BudgetCategory = 'transport' | PinCategory;

export type MapStyleId = 'positron' | 'liberty';

export type ActiveTab = 'itinerary' | 'city' | 'budget';

export const ID_PATTERN = '^[a-zA-Z0-9_\\-]+$';

export const FIELD_LIMITS = {
  idMax: 128,
  displayNameMax: 100,
  tripTitleMax: 100,
  tripDescriptionMax: 320,
  dateMax: 20,
  cityNameMax: 80,
  countryMax: 80,
  cityNotesMax: 1000,
  durationTextMax: 40,
  carrierMax: 80,
  legNotesMax: 600,
  pinTitleMax: 100,
  addressMax: 180,
  pinNotesMax: 1200,
  maxCost: 10_000_000,
  maxNights: 365,
  maxDayNumber: 365,
} as const;

export const CURRENCY_CODES: readonly CurrencyCode[] = [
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
];

export const TRANSPORT_MODES: readonly TransportMode[] = [
  'flight',
  'train',
  'drive',
  'ferry',
  'bus',
];

export const PIN_CATEGORIES: readonly PinCategory[] = [
  'stay',
  'food',
  'sightseeing',
  'activity',
  'shopping',
  'transit',
  'other',
];

export const BUDGET_CATEGORIES: readonly BudgetCategory[] = [
  'transport',
  'stay',
  'food',
  'sightseeing',
  'activity',
  'shopping',
  'transit',
  'other',
];

export type CategoryCaps = Partial<Record<BudgetCategory, number>>;

export interface Trip {
  id: string;
  title: string;
  description: string;
  homeCurrency: CurrencyCode;
  totalBudgetCap: number;
  categoryCaps: CategoryCaps;
  startDate: string;
  endDate: string;
  mapStyle: MapStyleId;
  createdAt: string;
  updatedAt: string;
}

export interface CityStop {
  id: string;
  tripId: string;
  name: string;
  country: string;
  latitude: number;
  longitude: number;
  order: number;
  nights: number;
  arrivalDate: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransitLeg {
  id: string;
  tripId: string;
  fromCityId: string;
  toCityId: string;
  mode: TransportMode;
  cost: number;
  currency: CurrencyCode;
  durationText: string;
  carrier: string;
  notes: string;
  updatedAt: string;
}

export interface CityPin {
  id: string;
  tripId: string;
  cityId: string;
  title: string;
  category: PinCategory;
  latitude: number;
  longitude: number;
  address: string;
  notes: string;
  cost: number;
  currency: CurrencyCode;
  dayNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface GeocodeResult {
  id: string;
  name: string;
  country: string;
  region?: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

export interface ToastMessage {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface TravelDataset {
  trips: Trip[];
  cities: CityStop[];
  legs: TransitLeg[];
  pins: CityPin[];
}
