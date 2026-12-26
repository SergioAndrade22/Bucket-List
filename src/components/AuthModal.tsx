import { AnimatePresence, motion } from 'framer-motion';
import { Cloud, Upload, X } from 'lucide-react';

interface MigrationModalProps {
  open: boolean;
  localTripCount: number;
  uploading: boolean;
  onConfirm: () => void;
  onSkip: () => void;
}

export function MigrationModal({
  open,
  localTripCount,
  uploading,
  onConfirm,
  onSkip,
}: MigrationModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-ink/35 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-md bg-paper border border-hairline-strong rounded-xl shadow-xl p-6"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-lapis-soft text-lapis flex items-center justify-center shrink-0">
                  <Cloud className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-medium text-ink">
                    Sync local trips to cloud
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {localTripCount} {localTripCount === 1 ? 'trip' : 'trips'} found in this browser
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onSkip}
                disabled={uploading}
                aria-label="Close"
                className="p-1 text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-ink-secondary leading-relaxed mb-6">
              Would you like to copy your existing browser trips into your private Google-synced library so they stay available on every device?
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={uploading}
                onClick={onSkip}
                className="px-4 py-2 text-sm font-medium rounded-lg text-ink-secondary hover:bg-limestone transition-colors"
              >
                Not now
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={onConfirm}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover disabled:opacity-60 transition-colors"
              >
                <Upload className="w-4 h-4" />
                {uploading ? 'Uploading...' : 'Upload trips'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
