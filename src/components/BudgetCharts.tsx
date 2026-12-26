import { useState } from 'react';
import { CATEGORY_META } from '../data/catalog';
import { formatCompactCurrency, formatCurrency } from '../lib/currency';
import type { BudgetCategory, CurrencyCode } from '../types/travel';

interface CategorySlice {
  category: BudgetCategory;
  amount: number;
  percent: number;
  cap?: number;
}

interface CategoryDonutChartProps {
  slices: CategorySlice[];
  total: number;
  homeCurrency: CurrencyCode;
  activeCategory: BudgetCategory | 'all';
  onSelectCategory: (cat: BudgetCategory | 'all') => void;
}

export function CategoryDonutChart({
  slices,
  total,
  homeCurrency,
  activeCategory,
  onSelectCategory,
}: CategoryDonutChartProps) {
  const [hovered, setHovered] = useState<BudgetCategory | null>(null);

  const nonZero = slices.filter((s) => s.amount > 0);
  const size = 216;
  const strokeWidth = 28;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;
  const segments = nonZero.map((slice) => {
    const startOffset = circumference * (1 - cumulativePercent);
    const dashArray = `${Math.max(0, circumference * slice.percent - 1.5)} ${circumference}`;
    cumulativePercent += slice.percent;
    return { ...slice, startOffset, dashArray };
  });

  const focusedSlice =
    slices.find((s) => s.category === (hovered || (activeCategory !== 'all' ? activeCategory : null))) ||
    null;

  return (
    <div className="bg-ivory border border-hairline rounded-xl p-6 flex flex-col">
      <div className="flex items-baseline justify-between gap-2 mb-5">
        <h3 className="font-display text-lg font-medium text-ink">By category</h3>
        {activeCategory !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className="text-xs font-medium text-lapis hover:underline"
          >
            Clear filter
          </button>
        )}
      </div>

      {nonZero.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10 text-center">
          <p className="text-sm text-ink-muted">
            Add fares or pin costs to visualize category distribution.
          </p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#f3efe8"
                strokeWidth={strokeWidth}
              />
              {segments.map((seg) => {
                const meta = CATEGORY_META[seg.category];
                const dimmed =
                  (hovered && hovered !== seg.category) ||
                  (!hovered && activeCategory !== 'all' && activeCategory !== seg.category);
                return (
                  <circle
                    key={seg.category}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={meta.color}
                    strokeWidth={hovered === seg.category ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.startOffset}
                    opacity={dimmed ? 0.3 : 1}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHovered(seg.category)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() =>
                      onSelectCategory(activeCategory === seg.category ? 'all' : seg.category)
                    }
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-4">
              <span className="text-[11px] text-ink-muted">
                {focusedSlice ? CATEGORY_META[focusedSlice.category].label : 'Total spend'}
              </span>
              <span className="font-mono text-lg font-semibold text-ink tabular-nums mt-0.5">
                {formatCompactCurrency(focusedSlice ? focusedSlice.amount : total, homeCurrency)}
              </span>
              {focusedSlice && (
                <span className="text-[11px] font-mono text-ink-secondary tabular-nums">
                  {(focusedSlice.percent * 100).toFixed(0)}%
                </span>
              )}
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {nonZero.map((slice) => {
              const meta = CATEGORY_META[slice.category];
              const isActive = activeCategory === slice.category;
              return (
                <button
                  key={slice.category}
                  type="button"
                  onMouseEnter={() => setHovered(slice.category)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelectCategory(isActive ? 'all' : slice.category)}
                  className={`w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-left transition-colors ${
                    isActive ? 'bg-lapis-soft' : 'hover:bg-limestone/70'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="text-xs font-medium text-ink truncate">{meta.label}</span>
                  </span>
                  <span className="flex items-center gap-2.5 shrink-0 font-mono text-xs tabular-nums">
                    <span className="text-ink-muted w-9 text-right">
                      {(slice.percent * 100).toFixed(0)}%
                    </span>
                    <span className="text-ink font-medium">
                      {formatCurrency(slice.amount, homeCurrency)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface CitySpendDatum {
  cityId: string;
  cityName: string;
  pinSpend: number;
  transitSpend: number;
  total: number;
}

interface CitySpendBarChartProps {
  data: CitySpendDatum[];
  homeCurrency: CurrencyCode;
  activeCityId: string;
  onSelectCity: (cityId: string) => void;
}

export function CitySpendBarChart({
  data,
  homeCurrency,
  activeCityId,
  onSelectCity,
}: CitySpendBarChartProps) {
  const maxTotal = Math.max(1, ...data.map((d) => d.total));

  return (
    <div className="bg-ivory border border-hairline rounded-xl p-6 flex flex-col">
      <div className="flex items-baseline justify-between gap-2 mb-5">
        <h3 className="font-display text-lg font-medium text-ink">By destination</h3>
        <div className="flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2 rounded-xs bg-forest" />
            In-city
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2 rounded-xs bg-lapis" />
            Arrival leg
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10 text-center">
          <p className="text-sm text-ink-muted">Add cities to compare spending across stops.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {data.map((item) => {
            const pinPct = (item.pinSpend / maxTotal) * 100;
            const transitPct = (item.transitSpend / maxTotal) * 100;
            const isActive = activeCityId === item.cityId;
            return (
              <button
                key={item.cityId}
                type="button"
                onClick={() => onSelectCity(isActive ? 'all' : item.cityId)}
                className={`w-full text-left rounded-lg px-2.5 py-2 -mx-2.5 transition-colors ${
                  isActive ? 'bg-lapis-soft' : 'hover:bg-limestone/60'
                }`}
              >
                <div className="flex items-baseline justify-between gap-3 mb-1.5">
                  <span className="text-sm font-medium text-ink truncate">{item.cityName}</span>
                  <span className="font-mono text-xs font-medium text-ink tabular-nums shrink-0">
                    {formatCurrency(item.total, homeCurrency)}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-limestone rounded-full overflow-hidden flex">
                  {pinPct > 0 && (
                    <div
                      className="h-full bg-forest transition-all duration-300"
                      style={{ width: `${pinPct}%` }}
                    />
                  )}
                  {transitPct > 0 && (
                    <div
                      className="h-full bg-lapis transition-all duration-300"
                      style={{ width: `${transitPct}%` }}
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
