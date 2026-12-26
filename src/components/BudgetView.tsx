import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Download,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CATEGORY_META,
  CURRENCIES,
  PIN_CATEGORY_META,
  TRANSPORT_MODE_META,
} from '../data/catalog';
import { convertCurrency, formatCurrency, getRateLabel } from '../lib/currency';
import { useTripStore } from '../store/useTripStore';
import {
  BUDGET_CATEGORIES,
  CURRENCY_CODES,
  type BudgetCategory,
  type CategoryCaps,
  type CurrencyCode,
} from '../types/travel';
import { CategoryDonutChart, CitySpendBarChart } from './BudgetCharts';

interface LedgerItem {
  id: string;
  sourceType: 'leg' | 'pin';
  sourceId: string;
  title: string;
  subtitle: string;
  category: BudgetCategory;
  cityId: string;
  cityName: string;
  cost: number;
  currency: CurrencyCode;
  convertedCost: number;
}

export function BudgetView() {
  const trips = useTripStore((s) => s.trips);
  const allCities = useTripStore((s) => s.cities);
  const allLegs = useTripStore((s) => s.legs);
  const allPins = useTripStore((s) => s.pins);
  const activeTripId = useTripStore((s) => s.activeTripId);
  const fxBase = useTripStore((s) => s.fxBase);
  const fxRates = useTripStore((s) => s.fxRates);
  const fxUpdatedAt = useTripStore((s) => s.fxUpdatedAt);
  const fxSource = useTripStore((s) => s.fxSource);
  const fxLoading = useTripStore((s) => s.fxLoading);
  const fetchFxRates = useTripStore((s) => s.fetchFxRates);
  const updateTrip = useTripStore((s) => s.updateTrip);
  const updateLeg = useTripStore((s) => s.updateLeg);
  const updatePin = useTripStore((s) => s.updatePin);
  const selectCity = useTripStore((s) => s.selectCity);
  const pushToast = useTripStore((s) => s.pushToast);

  const categoryFilter = useTripStore((s) => s.budgetCategoryFilter);
  const setCategoryFilter = useTripStore((s) => s.setBudgetCategoryFilter);
  const cityFilter = useTripStore((s) => s.budgetCityFilter);
  const setCityFilter = useTripStore((s) => s.setBudgetCityFilter);
  const sortBy = useTripStore((s) => s.budgetSort);
  const setSortBy = useTripStore((s) => s.setBudgetSort);

  const [showCapsEditor, setShowCapsEditor] = useState(false);
  const [includeFree, setIncludeFree] = useState(false);
  const [editingCapInput, setEditingCapInput] = useState<string | null>(null);

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  const cities = useMemo(
    () =>
      allCities
        .filter((c) => c.tripId === activeTripId)
        .sort((a, b) => a.order - b.order),
    [allCities, activeTripId],
  );

  const cityById = useMemo(() => new Map(cities.map((c) => [c.id, c])), [cities]);

  const legs = useMemo(
    () => allLegs.filter((l) => l.tripId === activeTripId),
    [allLegs, activeTripId],
  );

  const pins = useMemo(
    () => allPins.filter((p) => p.tripId === activeTripId),
    [allPins, activeTripId],
  );

  const homeCurrency: CurrencyCode = activeTrip?.homeCurrency || 'USD';

  const ledger = useMemo<LedgerItem[]>(() => {
    const items: LedgerItem[] = [];

    for (const leg of legs) {
      const from = cityById.get(leg.fromCityId);
      const to = cityById.get(leg.toCityId);
      const converted = convertCurrency(leg.cost, leg.currency, homeCurrency, fxRates, fxBase);
      items.push({
        id: `ledger_${leg.id}`,
        sourceType: 'leg',
        sourceId: leg.id,
        title: `${from?.name || 'Origin'} → ${to?.name || 'Destination'}`,
        subtitle: `${TRANSPORT_MODE_META[leg.mode].label}${leg.carrier ? ` · ${leg.carrier}` : ''}`,
        category: 'transport',
        cityId: leg.toCityId,
        cityName: to?.name || 'Route',
        cost: leg.cost,
        currency: leg.currency,
        convertedCost: converted,
      });
    }

    for (const pin of pins) {
      const city = cityById.get(pin.cityId);
      const converted = convertCurrency(pin.cost, pin.currency, homeCurrency, fxRates, fxBase);
      items.push({
        id: `ledger_${pin.id}`,
        sourceType: 'pin',
        sourceId: pin.id,
        title: pin.title,
        subtitle: `${PIN_CATEGORY_META[pin.category].label} · ${city?.name || 'City'} · Day ${pin.dayNumber}`,
        category: pin.category,
        cityId: pin.cityId,
        cityName: city?.name || 'City',
        cost: pin.cost,
        currency: pin.currency,
        convertedCost: converted,
      });
    }

    return items;
  }, [legs, pins, cityById, homeCurrency, fxRates, fxBase]);

  const totalSpend = useMemo(
    () => ledger.reduce((sum, item) => sum + item.convertedCost, 0),
    [ledger],
  );

  const categoryTotals = useMemo(() => {
    const map = new Map<BudgetCategory, number>();
    for (const cat of BUDGET_CATEGORIES) map.set(cat, 0);
    for (const item of ledger) {
      map.set(item.category, (map.get(item.category) || 0) + item.convertedCost);
    }
    return map;
  }, [ledger]);

  const donutSlices = useMemo(
    () =>
      BUDGET_CATEGORIES.map((category) => {
        const amount = categoryTotals.get(category) || 0;
        return {
          category,
          amount,
          percent: totalSpend > 0 ? amount / totalSpend : 0,
          cap: activeTrip?.categoryCaps?.[category],
        };
      }).sort((a, b) => b.amount - a.amount),
    [categoryTotals, totalSpend, activeTrip],
  );

  const citySpendData = useMemo(
    () =>
      cities.map((city) => {
        const pinSpend = ledger
          .filter((i) => i.sourceType === 'pin' && i.cityId === city.id)
          .reduce((s, i) => s + i.convertedCost, 0);
        const transitSpend = ledger
          .filter((i) => i.sourceType === 'leg' && i.cityId === city.id)
          .reduce((s, i) => s + i.convertedCost, 0);
        return {
          cityId: city.id,
          cityName: city.name,
          pinSpend,
          transitSpend,
          total: pinSpend + transitSpend,
        };
      }),
    [cities, ledger],
  );

  const filteredLedger = useMemo(() => {
    const list = ledger.filter((item) => {
      if (!includeFree && item.cost <= 0) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (cityFilter !== 'all' && item.cityId !== cityFilter) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'amount-desc') return b.convertedCost - a.convertedCost;
      if (sortBy === 'amount-asc') return a.convertedCost - b.convertedCost;
      if (sortBy === 'category') return a.category.localeCompare(b.category);
      return a.title.localeCompare(b.title);
    });
    return list;
  }, [ledger, includeFree, categoryFilter, cityFilter, sortBy]);

  if (!activeTrip) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 bg-paper">
        <div className="max-w-md text-center">
          <h2 className="font-display text-2xl font-medium text-ink mb-2">
            No trip selected
          </h2>
          <p className="text-sm text-ink-secondary">
            Create or choose a trip in the Itinerary tab to start tracking multi-currency expenses and budget caps.
          </p>
        </div>
      </div>
    );
  }

  const totalCap = activeTrip.totalBudgetCap || 0;
  const remaining = totalCap > 0 ? totalCap - totalSpend : 0;
  const utilization = totalCap > 0 ? totalSpend / totalCap : 0;
  const totalNights = cities.reduce((sum, c) => sum + c.nights, 0);

  const capStatus =
    totalCap === 0
      ? { label: 'No cap set', colorClass: 'text-ink-muted', barColor: '#1e3a5f' }
      : utilization > 1
        ? { label: 'Over budget', colorClass: 'text-oxblood', barColor: '#9b2226' }
        : utilization >= 0.85
          ? { label: 'Approaching cap', colorClass: 'text-ochre', barColor: '#9a6b16' }
          : { label: 'Within budget', colorClass: 'text-forest', barColor: '#264e36' };

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    updateTrip(activeTrip.id, { homeCurrency: nextCurrency });
    void fetchFxRates(nextCurrency);
  };

  const handleCategoryCapChange = (cat: BudgetCategory, raw: string) => {
    const val = Math.max(0, Number(raw) || 0);
    const nextCaps: CategoryCaps = { ...activeTrip.categoryCaps };
    if (val > 0) {
      nextCaps[cat] = val;
    } else {
      delete nextCaps[cat];
    }
    updateTrip(activeTrip.id, { categoryCaps: nextCaps });
  };

  const handleExportCsv = () => {
    const rows = [
      ['Type', 'Title', 'City', 'Category', 'Original Amount', 'Currency', `Converted (${homeCurrency})`],
      ...ledger.map((i) => [
        i.sourceType === 'leg' ? 'Transport' : 'City Pin',
        `"${i.title.replace(/"/g, '""')}"`,
        `"${i.cityName.replace(/"/g, '""')}"`,
        CATEGORY_META[i.category].label,
        String(i.cost),
        i.currency,
        i.convertedCost.toFixed(2),
      ]),
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTrip.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-budget.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported budget ledger CSV', 'success');
  };

  return (
    <div className="flex-1 overflow-y-auto editorial-scroll bg-paper">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 space-y-8">
        {/* Header Row */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-hairline">
          <div>
            <p className="text-xs font-medium text-ink-muted mb-1">
              Financial overview · {activeTrip.title}
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-medium text-ink tracking-tight">
              Trip budget ledger
            </h1>
            <p className="text-xs text-ink-muted mt-2">
              {fxSource === 'live'
                ? `Live exchange rates (${fxUpdatedAt})`
                : 'Using baseline offline exchange rates'}
              {' · '}
              {cities.length} {cities.length === 1 ? 'city' : 'cities'}
              {totalNights > 0 ? ` · ${totalNights} nights` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Home reporting currency"
              value={homeCurrency}
              onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
              className="px-3 py-2 text-xs font-medium bg-ivory border border-hairline-strong rounded-lg text-ink"
            >
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code}>
                  {code} · {CURRENCIES[code].name}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={fxLoading}
              onClick={() => void fetchFxRates(homeCurrency)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-hairline-strong bg-ivory text-ink-secondary hover:text-ink transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
              Refresh rates
            </button>

            <button
              type="button"
              onClick={() => setShowCapsEditor((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                showCapsEditor
                  ? 'bg-lapis text-white border-lapis'
                  : 'bg-ivory border-hairline-strong text-ink-secondary hover:text-ink'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Category caps
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-hairline-strong bg-ivory text-ink-secondary hover:text-ink transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>

        {/* 4-Column Editorial KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-ivory border border-hairline rounded-xl p-5">
            <p className="text-xs text-ink-muted mb-1.5">Total estimated</p>
            <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
              {formatCurrency(totalSpend, homeCurrency)}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              {ledger.filter((i) => i.cost > 0).length} priced entries
            </p>
          </div>

          <div className="bg-ivory border border-hairline rounded-xl p-5">
            <p className="text-xs text-ink-muted mb-1.5">Total budget cap</p>
            {editingCapInput !== null ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateTrip(activeTrip.id, {
                    totalBudgetCap: Math.max(0, Number(editingCapInput) || 0),
                  });
                  setEditingCapInput(null);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editingCapInput}
                  onChange={(e) => setEditingCapInput(e.target.value)}
                  onBlur={() => {
                    updateTrip(activeTrip.id, {
                      totalBudgetCap: Math.max(0, Number(editingCapInput) || 0),
                    });
                    setEditingCapInput(null);
                  }}
                  autoFocus
                  className="w-full px-2 py-1 text-lg font-mono tabular-nums bg-paper border border-lapis rounded text-ink"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setEditingCapInput(totalCap > 0 ? String(totalCap) : '')}
                className="text-left group"
              >
                <p className="font-mono text-2xl font-semibold text-ink tabular-nums group-hover:text-lapis transition-colors">
                  {totalCap > 0 ? formatCurrency(totalCap, homeCurrency) : 'Set cap'}
                </p>
                <p className="text-[11px] text-lapis mt-1">Click to adjust</p>
              </button>
            )}
          </div>

          <div className="bg-ivory border border-hairline rounded-xl p-5">
            <p className="text-xs text-ink-muted mb-1.5">
              {totalCap === 0 ? 'Cap status' : remaining >= 0 ? 'Remaining' : 'Over cap by'}
            </p>
            <p className={`font-mono text-2xl font-semibold tabular-nums ${capStatus.colorClass}`}>
              {totalCap > 0 ? formatCurrency(Math.abs(remaining), homeCurrency) : '—'}
            </p>
            <p className={`text-[11px] font-medium mt-1 inline-flex items-center gap-1 ${capStatus.colorClass}`}>
              {totalCap > 0 && utilization > 1 ? (
                <AlertTriangle className="w-3 h-3" />
              ) : totalCap > 0 ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : null}
              {capStatus.label}
              {totalCap > 0 ? ` (${Math.round(utilization * 100)}%)` : ''}
            </p>
          </div>

          <div className="bg-ivory border border-hairline rounded-xl p-5">
            <p className="text-xs text-ink-muted mb-1.5">
              {totalNights > 0 ? 'Average per night' : 'Average per city'}
            </p>
            <p className="font-mono text-2xl font-semibold text-ink tabular-nums">
              {totalNights > 0
                ? formatCurrency(totalSpend / totalNights, homeCurrency)
                : cities.length > 0
                  ? formatCurrency(totalSpend / cities.length, homeCurrency)
                  : formatCurrency(0, homeCurrency)}
            </p>
            <p className="text-[11px] text-ink-muted mt-1">
              {cities.length > 0
                ? `${formatCurrency(totalSpend / cities.length, homeCurrency)} / stop`
                : 'Add cities to calculate'}
            </p>
          </div>
        </section>

        {/* Budget Cap Progress Bar */}
        {totalCap > 0 && (
          <div className="bg-ivory border border-hairline rounded-xl p-5">
            <div className="flex items-center justify-between gap-2 text-xs mb-2">
              <span className="font-medium text-ink">{capStatus.label}</span>
              <span className="font-mono tabular-nums text-ink-secondary">
                {formatCurrency(totalSpend, homeCurrency)} of {formatCurrency(totalCap, homeCurrency)}
              </span>
            </div>
            <div className="h-3 w-full bg-limestone rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${Math.min(100, utilization * 100)}%`,
                  backgroundColor: capStatus.barColor,
                }}
              />
            </div>
          </div>
        )}

        {/* Optional Category Caps Editor */}
        {showCapsEditor && (
          <section className="bg-limestone/60 border border-hairline rounded-xl p-6">
            <div className="flex items-baseline justify-between gap-2 mb-4">
              <h2 className="font-display text-lg font-medium text-ink">
                Category spending caps ({homeCurrency})
              </h2>
              <button
                type="button"
                onClick={() => setShowCapsEditor(false)}
                className="text-xs font-medium text-lapis hover:underline"
              >
                Done
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {BUDGET_CATEGORIES.map((cat) => {
                const spent = categoryTotals.get(cat) || 0;
                const cap = activeTrip.categoryCaps?.[cat] || 0;
                const over = cap > 0 && spent > cap;
                const near = cap > 0 && !over && spent / cap >= 0.85;
                return (
                  <div key={cat} className="bg-ivory border border-hairline rounded-lg p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: CATEGORY_META[cat].color }}
                        />
                        {CATEGORY_META[cat].label}
                      </span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          over ? 'text-oxblood font-semibold' : near ? 'text-ochre' : 'text-ink-muted'
                        }`}
                      >
                        {formatCurrency(spent, homeCurrency)}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="No cap"
                      value={cap > 0 ? cap : ''}
                      onChange={(e) => handleCategoryCapChange(cat, e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-paper border border-hairline-strong rounded-md text-ink"
                    />
                    {cap > 0 && (
                      <div className="mt-2">
                        <div className="h-1.5 w-full bg-limestone rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.min(100, (spent / cap) * 100)}%`,
                              backgroundColor: over
                                ? '#9b2226'
                                : near
                                  ? '#9a6b16'
                                  : CATEGORY_META[cat].color,
                            }}
                          />
                        </div>
                        <p
                          className={`mt-1 text-[10px] ${
                            over ? 'text-oxblood' : near ? 'text-ochre' : 'text-ink-muted'
                          }`}
                        >
                          {over
                            ? `Over by ${formatCurrency(spent - cap, homeCurrency)}`
                            : `${Math.round((spent / cap) * 100)}% of cap`}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Charts Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
          <CategoryDonutChart
            slices={donutSlices}
            total={totalSpend}
            homeCurrency={homeCurrency}
            activeCategory={categoryFilter}
            onSelectCategory={setCategoryFilter}
          />
          <CitySpendBarChart
            data={citySpendData}
            homeCurrency={homeCurrency}
            activeCityId={cityFilter}
            onSelectCity={setCityFilter}
          />
        </section>

        {/* Expense Ledger */}
        <section className="bg-ivory border border-hairline rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-hairline flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-medium text-ink">Itemized ledger</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Edits sync directly with your itinerary legs and city pins
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as BudgetCategory | 'all')}
                className="px-2.5 py-1.5 text-xs bg-paper border border-hairline-strong rounded-lg text-ink"
              >
                <option value="all">All categories</option>
                {BUDGET_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by city"
                value={cityFilter}
                onChange={(e) => setCityFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-paper border border-hairline-strong rounded-lg text-ink"
              >
                <option value="all">All cities</option>
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  setSortBy(
                    sortBy === 'amount-desc'
                      ? 'amount-asc'
                      : sortBy === 'amount-asc'
                        ? 'category'
                        : 'amount-desc',
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-paper border border-hairline-strong rounded-lg text-ink-secondary hover:text-ink"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortBy === 'amount-desc'
                  ? 'High → Low'
                  : sortBy === 'amount-asc'
                    ? 'Low → High'
                    : 'Category'}
              </button>

              <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary ml-1">
                <input
                  type="checkbox"
                  checked={includeFree}
                  onChange={(e) => setIncludeFree(e.target.checked)}
                  className="accent-lapis"
                />
                Show $0
              </label>
            </div>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-ink-secondary">
                No matching expenses found. Try adjusting filters or enabling &ldquo;Show $0&rdquo; to enter costs.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-hairline bg-limestone/40 text-left text-[11px] font-medium text-ink-muted">
                    <th className="py-2.5 px-6">Item</th>
                    <th className="py-2.5 px-4 hidden sm:table-cell">Category</th>
                    <th className="py-2.5 px-4 text-right">Original amount</th>
                    <th className="py-2.5 px-6 text-right">{homeCurrency} equivalent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {filteredLedger.map((item) => {
                    const meta = CATEGORY_META[item.category];
                    const isForeign = item.currency !== homeCurrency;
                    return (
                      <tr key={item.id} className="hover:bg-paper transition-colors">
                        <td className="py-3 px-6 max-w-[280px]">
                          <button
                            type="button"
                            onClick={() => {
                              if (item.sourceType === 'pin') {
                                selectCity(item.cityId, true);
                              }
                            }}
                            className={`text-left font-medium text-ink block truncate max-w-full ${
                              item.sourceType === 'pin' ? 'hover:text-lapis' : ''
                            }`}
                          >
                            {item.title}
                          </button>
                          <p className="text-xs text-ink-muted truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        </td>

                        <td className="py-3 px-4 hidden sm:table-cell text-xs text-ink-secondary whitespace-nowrap">
                          {meta.label}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              aria-label={`Cost for ${item.title}`}
                              value={item.cost === 0 ? '' : item.cost}
                              placeholder="0"
                              onChange={(e) => {
                                const nextCost = Math.max(0, Number(e.target.value) || 0);
                                if (item.sourceType === 'leg') {
                                  updateLeg(item.sourceId, { cost: nextCost });
                                } else {
                                  updatePin(item.sourceId, { cost: nextCost });
                                }
                              }}
                              className="w-24 px-2 py-1 text-right text-xs font-mono tabular-nums bg-paper border border-hairline rounded text-ink"
                            />
                            <select
                              aria-label={`Currency for ${item.title}`}
                              value={item.currency}
                              onChange={(e) => {
                                const nextCurr = e.target.value as CurrencyCode;
                                if (item.sourceType === 'leg') {
                                  updateLeg(item.sourceId, { currency: nextCurr });
                                } else {
                                  updatePin(item.sourceId, { currency: nextCurr });
                                }
                              }}
                              className="px-1.5 py-1 text-xs font-mono bg-paper border border-hairline rounded text-ink"
                            >
                              {CURRENCY_CODES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>

                        <td className="py-3 px-6 text-right whitespace-nowrap">
                          <span className="font-mono text-sm font-medium text-ink tabular-nums">
                            {formatCurrency(item.convertedCost, homeCurrency)}
                          </span>
                          {isForeign && item.cost > 0 && (
                            <p className="text-[10px] font-mono text-ink-muted tabular-nums mt-0.5">
                              {getRateLabel(item.currency, homeCurrency, fxRates, fxBase)}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
