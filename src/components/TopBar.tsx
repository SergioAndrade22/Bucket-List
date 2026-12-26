import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Cloud, CloudOff, LogIn, LogOut, Upload } from 'lucide-react';
import type { User } from 'firebase/auth';
import { useTripStore } from '../store/useTripStore';
import type { ActiveTab } from '../types/travel';

const TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'itinerary', label: 'Itinerary' },
  { id: 'city', label: 'City Map' },
  { id: 'budget', label: 'Budget' },
];

interface TopBarProps {
  user: User | null;
  authBusy: boolean;
  syncStatus: 'local' | 'syncing' | 'synced' | 'error';
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenMigration: () => void;
}

export function TopBar({
  user,
  authBusy,
  syncStatus,
  onSignIn,
  onSignOut,
  onOpenMigration,
}: TopBarProps) {
  const activeTab = useTripStore((s) => s.activeTab);
  const setActiveTab = useTripStore((s) => s.setActiveTab);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const syncLabel =
    syncStatus === 'synced'
      ? 'Cloud synced'
      : syncStatus === 'syncing'
        ? 'Syncing...'
        : syncStatus === 'error'
          ? 'Sync issue'
          : 'Saved locally';

  return (
    <header className="h-14 shrink-0 bg-paper border-b border-hairline px-4 md:px-6 flex items-center justify-between gap-4 md:gap-8 z-30">
      {/* Zone 1: Single text wordmark */}
      <button
        type="button"
        onClick={() => setActiveTab('itinerary')}
        className="font-display text-lg md:text-xl font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
      >
        Bucket List
      </button>

      {/* Zone 2: Clean workspace tab links with shared layoutId underline */}
      <nav aria-label="Workspace views" className="flex items-center gap-4 sm:gap-7 h-full">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative h-full flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary'
              }`}
            >
              {tab.label}
              {active && (
                <motion.span
                  layoutId="top-tab-underline"
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-lapis"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single account / Google sign-in action */}
      <div ref={menuRef} className="relative shrink-0">
        {user ? (
          <>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-2 py-1.5 px-2.5 rounded-lg border border-hairline hover:border-hairline-strong bg-ivory text-sm font-medium text-ink transition-colors whitespace-nowrap shrink-0"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-lapis text-white text-[10px] font-semibold flex items-center justify-center">
                  {(user.displayName || user.email || 'T').slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden sm:inline max-w-[120px] truncate">
                {user.displayName?.split(' ')[0] || 'Account'}
              </span>
            </button>

            {menuOpen && (
              <div className="absolute right-0 mt-2 w-60 bg-ivory border border-hairline-strong rounded-xl shadow-lg py-2 z-50">
                <div className="px-4 py-2 border-b border-hairline">
                  <p className="text-sm font-medium text-ink truncate">
                    {user.displayName || 'Traveler'}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{user.email}</p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-secondary">
                    {syncStatus === 'error' ? (
                      <CloudOff className="w-3.5 h-3.5 text-oxblood" />
                    ) : (
                      <Cloud className="w-3.5 h-3.5 text-forest" />
                    )}
                    <span>{syncLabel}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenMigration();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-ink-secondary hover:bg-limestone flex items-center gap-2 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Upload local trips
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full px-4 py-2 text-left text-sm text-oxblood hover:bg-oxblood-soft flex items-center gap-2 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            )}
          </>
        ) : (
          <button
            type="button"
            disabled={authBusy}
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{authBusy ? 'Signing in...' : 'Sign in'}</span>
            <span className="sm:hidden">Sign in</span>
          </button>
        )}
      </div>
    </header>
  );
}
