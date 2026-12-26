import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useTripStore } from '../store/useTripStore';

export function ToastStack() {
  const toasts = useTripStore((s) => s.toasts);
  const dismissToast = useTripStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-xs w-full sm:w-auto"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border text-sm shadow-md ${
              toast.tone === 'error'
                ? 'bg-oxblood-soft border-oxblood/30 text-oxblood'
                : toast.tone === 'success'
                  ? 'bg-forest-soft border-forest/25 text-forest'
                  : 'bg-ivory border-hairline-strong text-ink'
            }`}
          >
            <span className="font-medium leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="opacity-60 hover:opacity-100 transition-opacity shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
