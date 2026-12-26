import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { MigrationModal } from './components/AuthModal';
import { BudgetView } from './components/BudgetView';
import { CityView } from './components/CityView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ItineraryView } from './components/ItineraryView';
import { ToastStack } from './components/ToastStack';
import { TopBar } from './components/TopBar';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  deleteTripCascade,
  ensureTripInCloud,
  ensureUserProfile,
  hasAnyCloudTrips,
  removeCityDoc,
  removeLegDoc,
  removePinDoc,
  saveCityDoc,
  saveLegDoc,
  savePinDoc,
  saveTripDoc,
  subscribeTripDetails,
  subscribeUserTrips,
  uploadLocalDatasetToCloud,
} from './services/firestoreSync';
import { registerCloudSyncAdapter, useTripStore } from './store/useTripStore';
import type { TravelDataset } from './types/travel';

function BucketListWorkspace() {
  const activeTab = useTripStore((s) => s.activeTab);
  const activeTripId = useTripStore((s) => s.activeTripId);
  const cloudActive = useTripStore((s) => s.cloudActive);
  const trips = useTripStore((s) => s.trips);
  const fetchFxRates = useTripStore((s) => s.fetchFxRates);
  const setCloudActive = useTripStore((s) => s.setCloudActive);
  const applyCloudTrips = useTripStore((s) => s.applyCloudTrips);
  const applyCloudTripDetails = useTripStore((s) => s.applyCloudTripDetails);
  const getLocalDataset = useTripStore((s) => s.getLocalDataset);
  const pushToast = useTripStore((s) => s.pushToast);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'local' | 'syncing' | 'synced' | 'error'>('local');
  const [migrationOpen, setMigrationOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const pendingLocalRef = useRef<TravelDataset | null>(null);
  const debounceTimersRef = useRef<Map<string, number>>(new Map());
  const knownCloudTripIdsRef = useRef<Set<string>>(new Set());
  const inflightTripEnsureRef = useRef<Map<string, Promise<void>>>(new Map());

  // Run Firestore connectivity check and load initial FX rates for active trip
  useEffect(() => {
    void testConnection();
    const activeTrip = trips.find((t) => t.id === activeTripId);
    void fetchFxRates(activeTrip?.homeCurrency || 'USD');
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setCloudActive(false);
        setSyncStatus('local');
        registerCloudSyncAdapter(null);
      }
    });
    return unsubscribe;
  }, [setCloudActive]);

  // Helper to debounce high-frequency writes (notes, cost typing, nights stepper)
  const scheduleWrite = useCallback(
    (key: string, fn: () => Promise<void>, delayMs = 700) => {
      const existing = debounceTimersRef.current.get(key);
      if (existing) window.clearTimeout(existing);
      setSyncStatus('syncing');
      const timer = window.setTimeout(() => {
        debounceTimersRef.current.delete(key);
        void fn()
          .then(() => setSyncStatus('synced'))
          .catch(() => {
            setSyncStatus('error');
            pushToast('Could not sync change to cloud.', 'error');
          });
      }, delayMs);
      debounceTimersRef.current.set(key, timer);
    },
    [pushToast],
  );

  // Register outbound cloud adapter & attach trips listener when authenticated
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const ensureParentTrip = (tripId: string): Promise<void> => {
      if (knownCloudTripIdsRef.current.has(tripId)) return Promise.resolve();
      const existing = inflightTripEnsureRef.current.get(tripId);
      if (existing) return existing;
      const promise = ensureTripInCloud(uid, getLocalDataset(), tripId)
        .then(() => {
          knownCloudTripIdsRef.current.add(tripId);
        })
        .finally(() => {
          inflightTripEnsureRef.current.delete(tripId);
        });
      inflightTripEnsureRef.current.set(tripId, promise);
      return promise;
    };

    registerCloudSyncAdapter({
      onTripSave: (trip, isNew) => {
        scheduleWrite(
          `trip:${trip.id}`,
          async () => {
            await saveTripDoc(uid, trip, isNew);
            knownCloudTripIdsRef.current.add(trip.id);
          },
          isNew ? 0 : 700,
        );
      },
      onTripDelete: (tripId) => {
        knownCloudTripIdsRef.current.delete(tripId);
        void deleteTripCascade(uid, tripId)
          .then(() => setSyncStatus('synced'))
          .catch(() => setSyncStatus('error'));
      },
      onCitySave: (city, isNew) => {
        scheduleWrite(
          `city:${city.id}`,
          async () => {
            await ensureParentTrip(city.tripId);
            await saveCityDoc(uid, city, isNew);
          },
          isNew ? 0 : 650,
        );
      },
      onCityDelete: (tripId, cityId) => {
        if (!knownCloudTripIdsRef.current.has(tripId)) return;
        void removeCityDoc(uid, tripId, cityId).catch(() => setSyncStatus('error'));
      },
      onLegSave: (leg) => {
        scheduleWrite(
          `leg:${leg.id}`,
          async () => {
            await ensureParentTrip(leg.tripId);
            await saveLegDoc(uid, leg);
          },
          650,
        );
      },
      onLegDelete: (tripId, legId) => {
        if (!knownCloudTripIdsRef.current.has(tripId)) return;
        void removeLegDoc(uid, tripId, legId).catch(() => setSyncStatus('error'));
      },
      onPinSave: (pin, isNew) => {
        scheduleWrite(
          `pin:${pin.id}`,
          async () => {
            await ensureParentTrip(pin.tripId);
            await savePinDoc(uid, pin, isNew);
          },
          isNew ? 0 : 650,
        );
      },
      onPinDelete: (tripId, pinId) => {
        if (!knownCloudTripIdsRef.current.has(tripId)) return;
        void removePinDoc(uid, tripId, pinId).catch(() => setSyncStatus('error'));
      },
    });

    let active = true;
    let unsubTrips: (() => void) | null = null;

    const bootstrapCloud = async () => {
      setSyncStatus('syncing');
      try {
        const localSnapshot = getLocalDataset();
        await ensureUserProfile(
          uid,
          user.displayName || user.email || 'Traveler',
          localSnapshot.trips[0]?.homeCurrency || 'USD',
        );
        const alreadyHasCloud = await hasAnyCloudTrips(uid);
        if (!active) return;

        if (!alreadyHasCloud && localSnapshot.trips.length > 0) {
          pendingLocalRef.current = localSnapshot;
          setMigrationOpen(true);
        }

        setCloudActive(true);
        unsubTrips = subscribeUserTrips(
          uid,
          (cloudTrips) => {
            knownCloudTripIdsRef.current = new Set(cloudTrips.map((t) => t.id));
            if (cloudTrips.length > 0) {
              applyCloudTrips(cloudTrips);
            }
            setSyncStatus('synced');
          },
          () => setSyncStatus('error'),
        );
      } catch {
        setSyncStatus('error');
        pushToast('Cloud sync is temporarily unavailable. Local saves remain active.', 'error');
      }
    };

    void bootstrapCloud();

    return () => {
      active = false;
      unsubTrips?.();
      registerCloudSyncAdapter(null);
      knownCloudTripIdsRef.current.clear();
      inflightTripEnsureRef.current.clear();
      debounceTimersRef.current.forEach((t) => window.clearTimeout(t));
      debounceTimersRef.current.clear();
    };
  }, [authReady, user, scheduleWrite, setCloudActive, applyCloudTrips, getLocalDataset, pushToast]);

  // Subscribe to subcollections of the currently active trip when signed in
  useEffect(() => {
    if (!authReady || !user || !activeTripId || !cloudActive) return;

    const unsubscribe = subscribeTripDetails(user.uid, activeTripId, {
      onCities: (cities) => {
        const state = useTripStore.getState();
        const curLegs = state.legs.filter((l) => l.tripId === activeTripId);
        const curPins = state.pins.filter((p) => p.tripId === activeTripId);
        if (cities.length > 0) {
          applyCloudTripDetails(activeTripId, cities, curLegs, curPins);
        }
      },
      onLegs: (legs) => {
        const state = useTripStore.getState();
        const curCities = state.cities.filter((c) => c.tripId === activeTripId);
        const curPins = state.pins.filter((p) => p.tripId === activeTripId);
        if (curCities.length > 0 || legs.length > 0) {
          applyCloudTripDetails(activeTripId, curCities, legs, curPins);
        }
      },
      onPins: (pins) => {
        const state = useTripStore.getState();
        const curCities = state.cities.filter((c) => c.tripId === activeTripId);
        const curLegs = state.legs.filter((l) => l.tripId === activeTripId);
        if (curCities.length > 0 || pins.length > 0) {
          applyCloudTripDetails(activeTripId, curCities, curLegs, pins);
        }
      },
      onError: () => setSyncStatus('error'),
    });

    return unsubscribe;
  }, [authReady, user, activeTripId, cloudActive, applyCloudTripDetails]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast('Signed in with Google', 'success');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled';
      if (!msg.includes('popup-closed-by-user')) {
        pushToast('Unable to complete Google sign-in.', 'error');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      pushToast('Signed out — local trips remain saved', 'info');
    } catch {
      pushToast('Unable to sign out right now.', 'error');
    }
  };

  const handleConfirmMigration = async () => {
    if (!user) return;
    const dataset = pendingLocalRef.current || getLocalDataset();
    setUploading(true);
    try {
      const count = await uploadLocalDatasetToCloud(user.uid, dataset);
      pushToast(`Synced ${count} ${count === 1 ? 'trip' : 'trips'} to cloud`, 'success');
      setMigrationOpen(false);
      pendingLocalRef.current = null;
      setSyncStatus('synced');
    } catch {
      pushToast('Could not upload local trips. Please try again.', 'error');
      setSyncStatus('error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="h-screen flex flex-col bg-paper text-ink overflow-hidden">
      <TopBar
        user={user}
        authBusy={authBusy}
        syncStatus={syncStatus}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        onOpenMigration={() => {
          pendingLocalRef.current = getLocalDataset();
          setMigrationOpen(true);
        }}
      />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="flex-1 flex flex-col min-h-0 overflow-hidden"
        >
          {activeTab === 'itinerary' && <ItineraryView />}
          {activeTab === 'city' && <CityView />}
          {activeTab === 'budget' && <BudgetView />}
        </motion.div>
      </AnimatePresence>

      <MigrationModal
        open={migrationOpen}
        localTripCount={(pendingLocalRef.current || getLocalDataset()).trips.length}
        uploading={uploading}
        onConfirm={() => void handleConfirmMigration()}
        onSkip={() => {
          setMigrationOpen(false);
          pendingLocalRef.current = null;
        }}
      />

      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <BucketListWorkspace />
      </MotionConfig>
    </ErrorBoundary>
  );
}
