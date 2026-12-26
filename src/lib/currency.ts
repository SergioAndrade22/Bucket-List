import { CURRENCIES, FALLBACK_RATES_USD } from '../data/catalog';
import type { CurrencyCode } from '../types/travel';

/**
 * Convert an amount from one currency to another using a rates map keyed against `base`.
 */
export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: Record<string, number>,
  base: CurrencyCode,
): number {
  if (!Number.isFinite(amount) || amount === 0) return 0;
  if (from === to) return amount;

  const effectiveRates = Object.keys(rates).length > 0 ? rates : FALLBACK_RATES_USD;
  const effectiveBase = Object.keys(rates).length > 0 ? base : 'USD';

  const fromRate = from === effectiveBase ? 1 : effectiveRates[from];
  const toRate = to === effectiveBase ? 1 : effectiveRates[to];

  if (fromRate && toRate && fromRate > 0) {
    return (amount / fromRate) * toRate;
  }

  // Fallback cross-rate via USD baseline
  const usdFrom = FALLBACK_RATES_USD[from] || 1;
  const usdTo = FALLBACK_RATES_USD[to] || 1;
  return (amount / usdFrom) * usdTo;
}

export function formatCurrency(amount: number, currency: CurrencyCode, showZero = true): string {
  if (!showZero && (!amount || amount === 0)) return '—';
  const meta = CURRENCIES[currency] || CURRENCIES.USD;
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: meta.decimals,
      maximumFractionDigits: meta.decimals,
    }).format(safe);
  } catch {
    return `${meta.symbol}${safe.toFixed(meta.decimals)}`;
  }
}

export function formatCompactCurrency(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 10000) {
    const meta = CURRENCIES[currency] || CURRENCIES.USD;
    return `${meta.symbol}${(safe / 1000).toFixed(safe >= 100000 ? 0 : 1)}k`;
  }
  return formatCurrency(safe, currency, true);
}

export function getRateLabel(
  from: CurrencyCode,
  to: CurrencyCode,
  rates: Record<string, number>,
  base: CurrencyCode,
): string {
  if (from === to) return '';
  const unit = convertCurrency(1, from, to, rates, base);
  const precision = unit < 0.1 ? 4 : unit < 10 ? 3 : 2;
  return `1 ${from} ≈ ${unit.toFixed(precision)} ${to}`;
}
