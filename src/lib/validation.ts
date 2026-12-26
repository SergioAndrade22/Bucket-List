import {
  BUDGET_CATEGORIES,
  CURRENCY_CODES,
  FIELD_LIMITS,
  ID_PATTERN,
  type CategoryCaps,
  type CurrencyCode,
  type MapStyleId,
  type PinCategory,
  PIN_CATEGORIES,
  type TransportMode,
  TRANSPORT_MODES,
} from '../types/travel';

const idRegex = new RegExp(ID_PATTERN);

export function createEntityId(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const raw = `${prefix}_${random}`.replace(/[^a-zA-Z0-9_-]/g, '');
  return raw.slice(0, FIELD_LIMITS.idMax);
}

export function isValidEntityId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= FIELD_LIMITS.idMax && idRegex.test(id);
}

export function clampText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function clampCost(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num * 100) / 100, FIELD_LIMITS.maxCost);
}

export function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function clampLat(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-85, Math.min(85, Number(value.toFixed(6))));
}

export function clampLng(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-180, Math.min(180, Number(value.toFixed(6))));
}

export function normalizeCurrency(value: unknown, fallback: CurrencyCode = 'USD'): CurrencyCode {
  return CURRENCY_CODES.includes(value as CurrencyCode) ? (value as CurrencyCode) : fallback;
}

export function normalizeTransportMode(value: unknown): TransportMode {
  return TRANSPORT_MODES.includes(value as TransportMode) ? (value as TransportMode) : 'flight';
}

export function normalizePinCategory(value: unknown): PinCategory {
  return PIN_CATEGORIES.includes(value as PinCategory) ? (value as PinCategory) : 'sightseeing';
}

export function normalizeMapStyle(value: unknown): MapStyleId {
  return value === 'liberty' ? 'liberty' : 'positron';
}

export function sanitizeCategoryCaps(input: unknown): CategoryCaps {
  const result: CategoryCaps = {};
  if (!input || typeof input !== 'object') return result;
  for (const key of BUDGET_CATEGORIES) {
    const val = (input as Record<string, unknown>)[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      result[key] = clampCost(val);
    }
  }
  return result;
}
