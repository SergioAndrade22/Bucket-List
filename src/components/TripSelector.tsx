import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Pencil, Plus, Trash2, X } from 'lucide-react';
import { CURRENCIES } from '../data/catalog';
import { useTripStore } from '../store/useTripStore';
import { CURRENCY_CODES, FIELD_LIMITS, type CurrencyCode, type Trip } from '../types/travel';

interface TripFormModalProps {
  mode: 'create' | 'edit';
  initialTrip?: Trip | null;
  onClose: () => void;
}

function TripFormModal({ mode, initialTrip, onClose }: TripFormModalProps) {
  const createTrip = useTripStore((s) => s.createTrip);
  const updateTrip = useTripStore((s) => s.updateTrip);
  const fetchFxRates = useTripStore((s) => s.fetchFxRates);

  const [title, setTitle] = useState(initialTrip?.title ?? '');
  const [description, setDescription] = useState(initialTrip?.description ?? '');
  const [homeCurrency, setHomeCurrency] = useState<CurrencyCode>(initialTrip?.homeCurrency ?? 'USD');
  const [budgetCap, setBudgetCap] = useState(
    initialTrip?.totalBudgetCap ? String(initialTrip.totalBudgetCap) : '',
  );
  const [startDate, setStartDate] = useState(initialTrip?.startDate ?? '');
  const [endDate, setEndDate] = useState(initialTrip?.endDate ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) {
      setError('Give your trip a title to continue.');
      return;
    }
    const parsedCap = budgetCap.trim() === '' ? 0 : Math.max(0, Number(budgetCap) || 0);
    if (mode === 'create') {
      createTrip({
        title: cleaned,
        description,
        homeCurrency,
        totalBudgetCap: parsedCap,
        startDate,
        endDate,
      });
    } else if (initialTrip) {
      updateTrip(initialTrip.id, {
        title: cleaned,
        description,
        homeCurrency,
        totalBudgetCap: parsedCap,
        startDate,
        endDate,
      });
    }
    void fetchFxRates(homeCurrency);
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-paper border border-hairline-strong rounded-xl shadow-xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
          <h2 className="font-display text-xl font-medium text-ink">
            {mode === 'create' ? 'New trip folio' : 'Edit trip details'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-limestone transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1.5">
              Trip title
            </label>
            <input
              type="text"
              value={title}
              maxLength={FIELD_LIMITS.tripTitleMax}
              onChange={(e) => {
                setTitle(e.target.value);
                setError('');
              }}
              placeholder="e.g., Spring Along the Amalfi Coast"
              className="w-full px-3.5 py-2.5 text-sm bg-ivory border border-hairline-strong rounded-lg text-ink placeholder:text-ink-muted"
              autoFocus
            />
            {error && <p className="mt-1 text-xs text-oxblood">{error}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1.5">
              Journal subtitle
            </label>
            <textarea
              rows={2}
              value={description}
              maxLength={FIELD_LIMITS.tripDescriptionMax}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="A brief note on pace, season, or highlights..."
              className="w-full px-3.5 py-2 text-sm bg-ivory border border-hairline-strong rounded-lg text-ink placeholder:text-ink-muted resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Home currency
              </label>
              <select
                value={homeCurrency}
                onChange={(e) => setHomeCurrency(e.target.value as CurrencyCode)}
                className="w-full px-3 py-2.5 text-sm bg-ivory border border-hairline-strong rounded-lg text-ink"
              >
                {CURRENCY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code} — {CURRENCIES[code].name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Total budget cap ({homeCurrency})
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                placeholder="Optional cap"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-ivory border border-hairline-strong rounded-lg text-ink placeholder:text-ink-muted"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                Start date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-ivory border border-hairline-strong rounded-lg text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                End date
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-ivory border border-hairline-strong rounded-lg text-ink"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-hairline">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium rounded-lg text-ink-secondary hover:bg-limestone transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover transition-colors"
            >
              {mode === 'create' ? 'Create trip' : 'Save changes'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
}

export function TripSelector() {
  const trips = useTripStore((s) => s.trips);
  const cities = useTripStore((s) => s.cities);
  const activeTripId = useTripStore((s) => s.activeTripId);
  const selectTrip = useTripStore((s) => s.selectTrip);
  const deleteTrip = useTripStore((s) => s.deleteTrip);

  const [listOpen, setListOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeTrip = trips.find((t) => t.id === activeTripId) ?? null;

  return (
    <div className="px-5 pt-5 pb-4 border-b border-hairline">
      <div className="relative">
        <button
          type="button"
          onClick={() => setListOpen((v) => !v)}
          className="w-full flex items-start justify-between gap-2 text-left group"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-ink-muted tracking-wide mb-1">
              Trip folio {trips.length > 0 ? `· ${trips.findIndex((t) => t.id === activeTripId) + 1} of ${trips.length}` : ''}
            </p>
            <h1 className="font-display text-2xl font-medium text-ink leading-tight truncate group-hover:text-lapis transition-colors">
              {activeTrip?.title || 'Create your first trip'}
            </h1>
          </div>
          <span className="mt-5 p-1 rounded-md text-ink-muted group-hover:bg-limestone group-hover:text-ink transition-colors shrink-0">
            <ChevronDown className={`w-4 h-4 transition-transform ${listOpen ? 'rotate-180' : ''}`} />
          </span>
        </button>

        <AnimatePresence>
          {listOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.16 }}
              className="absolute left-0 right-0 mt-2 bg-ivory border border-hairline-strong rounded-xl shadow-lg py-1.5 z-40 max-h-72 overflow-y-auto editorial-scroll"
            >
              {trips.map((trip) => {
                const count = cities.filter((c) => c.tripId === trip.id).length;
                const selected = trip.id === activeTripId;
                return (
                  <div
                    key={trip.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2 transition-colors ${
                      selected ? 'bg-lapis-soft' : 'hover:bg-limestone'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        selectTrip(trip.id);
                        setListOpen(false);
                        setConfirmDeleteId(null);
                      }}
                      className="flex-1 min-w-0 text-left flex items-center gap-2"
                    >
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selected ? 'text-lapis opacity-100' : 'opacity-0'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink truncate">{trip.title}</p>
                        <p className="text-xs text-ink-muted">
                          {count} {count === 1 ? 'city' : 'cities'} · {trip.homeCurrency}
                        </p>
                      </div>
                    </button>

                    {confirmDeleteId === trip.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            deleteTrip(trip.id);
                            setConfirmDeleteId(null);
                            setListOpen(false);
                          }}
                          className="px-2 py-1 text-[11px] font-medium rounded bg-oxblood text-white"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-1.5 py-1 text-[11px] text-ink-muted hover:text-ink"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(trip.id);
                        }}
                        aria-label={`Delete ${trip.title}`}
                        className="p-1.5 rounded text-ink-muted hover:text-oxblood hover:bg-oxblood-soft transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}

              <div className="border-t border-hairline mt-1 pt-1 px-2">
                <button
                  type="button"
                  onClick={() => {
                    setListOpen(false);
                    setModalMode('create');
                  }}
                  className="w-full px-2.5 py-2 text-left text-sm font-medium text-lapis hover:bg-lapis-soft rounded-lg flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  Create new trip
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {activeTrip && (
        <>
          {activeTrip.description && (
            <p className="mt-2 text-xs text-ink-secondary leading-relaxed line-clamp-2">
              {activeTrip.description}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="truncate">
              {activeTrip.homeCurrency}
              {activeTrip.startDate ? ` · ${activeTrip.startDate}` : ''}
              {activeTrip.endDate ? ` → ${activeTrip.endDate}` : ''}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setModalMode('edit')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-ink-secondary hover:bg-limestone hover:text-ink transition-colors"
              >
                <Pencil className="w-3 h-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setModalMode('create')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-lapis hover:bg-lapis-soft transition-colors font-medium"
              >
                <Plus className="w-3 h-3" />
                New
              </button>
            </div>
          </div>
        </>
      )}

      {!activeTrip && (
        <button
          type="button"
          onClick={() => setModalMode('create')}
          className="mt-3 w-full py-2.5 px-4 text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover transition-colors flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          New trip folio
        </button>
      )}

      <AnimatePresence>
        {modalMode && (
          <TripFormModal
            mode={modalMode}
            initialTrip={modalMode === 'edit' ? activeTrip : null}
            onClose={() => setModalMode(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
