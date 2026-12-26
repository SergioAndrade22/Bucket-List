import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  FIELD_LIMITS,
  type CityPin,
  type CityStop,
  type CurrencyCode,
  type TransitLeg,
  type TravelDataset,
  type Trip,
} from '../types/travel';
import { OperationType, db, handleFirestoreError } from '../lib/firebase';
import {
  clampCost,
  clampInt,
  clampLat,
  clampLng,
  clampText,
  normalizeCurrency,
  normalizeMapStyle,
  normalizePinCategory,
  normalizeTransportMode,
  sanitizeCategoryCaps,
} from '../lib/validation';

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function tripFromDoc(id: string, data: Record<string, unknown>): Trip {
  return {
    id,
    title: clampText(data.title, FIELD_LIMITS.tripTitleMax) || 'Untitled Trip',
    description: clampText(data.description, FIELD_LIMITS.tripDescriptionMax),
    homeCurrency: normalizeCurrency(data.homeCurrency, 'USD'),
    totalBudgetCap: clampCost(data.totalBudgetCap),
    categoryCaps: sanitizeCategoryCaps(data.categoryCaps),
    startDate: clampText(data.startDate, FIELD_LIMITS.dateMax),
    endDate: clampText(data.endDate, FIELD_LIMITS.dateMax),
    mapStyle: normalizeMapStyle(data.mapStyle),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function cityFromDoc(id: string, tripId: string, data: Record<string, unknown>): CityStop {
  return {
    id,
    tripId,
    name: clampText(data.name, FIELD_LIMITS.cityNameMax) || 'City',
    country: clampText(data.country, FIELD_LIMITS.countryMax),
    latitude: clampLat(Number(data.latitude)),
    longitude: clampLng(Number(data.longitude)),
    order: clampInt(data.order, 0, 500, 0),
    nights: clampInt(data.nights, 0, FIELD_LIMITS.maxNights, 2),
    arrivalDate: clampText(data.arrivalDate, FIELD_LIMITS.dateMax),
    notes: clampText(data.notes, FIELD_LIMITS.cityNotesMax),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function legFromDoc(id: string, tripId: string, data: Record<string, unknown>): TransitLeg {
  return {
    id,
    tripId,
    fromCityId: String(data.fromCityId || ''),
    toCityId: String(data.toCityId || ''),
    mode: normalizeTransportMode(data.mode),
    cost: clampCost(data.cost),
    currency: normalizeCurrency(data.currency, 'USD'),
    durationText: clampText(data.durationText, FIELD_LIMITS.durationTextMax),
    carrier: clampText(data.carrier, FIELD_LIMITS.carrierMax),
    notes: clampText(data.notes, FIELD_LIMITS.legNotesMax),
    updatedAt: tsToIso(data.updatedAt),
  };
}

function pinFromDoc(id: string, tripId: string, data: Record<string, unknown>): CityPin {
  return {
    id,
    tripId,
    cityId: String(data.cityId || ''),
    title: clampText(data.title, FIELD_LIMITS.pinTitleMax) || 'Pinned Place',
    category: normalizePinCategory(data.category),
    latitude: clampLat(Number(data.latitude)),
    longitude: clampLng(Number(data.longitude)),
    address: clampText(data.address, FIELD_LIMITS.addressMax),
    notes: clampText(data.notes, FIELD_LIMITS.pinNotesMax),
    cost: clampCost(data.cost),
    currency: normalizeCurrency(data.currency, 'USD'),
    dayNumber: clampInt(data.dayNumber, 1, FIELD_LIMITS.maxDayNumber, 1),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  preferredCurrency: CurrencyCode = 'USD',
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, path);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        displayName: clampText(displayName, FIELD_LIMITS.displayNameMax) || 'Traveler',
        preferredCurrency: normalizeCurrency(preferredCurrency, 'USD'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserTrips(
  uid: string,
  onData: (trips: Trip[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = `users/${uid}/trips`;
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => tripFromDoc(d.id, d.data() as Record<string, unknown>));
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeTripDetails(
  uid: string,
  tripId: string,
  handlers: {
    onCities: (cities: CityStop[]) => void;
    onLegs: (legs: TransitLeg[]) => void;
    onPins: (pins: CityPin[]) => void;
    onError?: (err: Error) => void;
  },
): () => void {
  const citiesPath = `users/${uid}/trips/${tripId}/cities`;
  const legsPath = `users/${uid}/trips/${tripId}/legs`;
  const pinsPath = `users/${uid}/trips/${tripId}/pins`;

  const unsubCities = onSnapshot(
    query(collection(db, citiesPath), where('ownerId', '==', uid), limit(100)),
    (snap) => {
      const list = snap.docs
        .map((d) => cityFromDoc(d.id, tripId, d.data() as Record<string, unknown>))
        .sort((a, b) => a.order - b.order);
      handlers.onCities(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, citiesPath);
      } catch (wrapped) {
        handlers.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );

  const unsubLegs = onSnapshot(
    query(collection(db, legsPath), where('ownerId', '==', uid), limit(100)),
    (snap) => {
      const list = snap.docs.map((d) => legFromDoc(d.id, tripId, d.data() as Record<string, unknown>));
      handlers.onLegs(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, legsPath);
      } catch (wrapped) {
        handlers.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );

  const unsubPins = onSnapshot(
    query(collection(db, pinsPath), where('ownerId', '==', uid), limit(250)),
    (snap) => {
      const list = snap.docs
        .map((d) => pinFromDoc(d.id, tripId, d.data() as Record<string, unknown>))
        .sort((a, b) => a.dayNumber - b.dayNumber || a.createdAt.localeCompare(b.createdAt));
      handlers.onPins(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, pinsPath);
      } catch (wrapped) {
        handlers.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );

  return () => {
    unsubCities();
    unsubLegs();
    unsubPins();
  };
}

export async function saveTripDoc(uid: string, trip: Trip, isNew: boolean): Promise<void> {
  const path = `users/${uid}/trips/${trip.id}`;
  const ref = doc(db, path);
  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        title: clampText(trip.title, FIELD_LIMITS.tripTitleMax) || 'Untitled Trip',
        description: clampText(trip.description, FIELD_LIMITS.tripDescriptionMax),
        homeCurrency: normalizeCurrency(trip.homeCurrency, 'USD'),
        totalBudgetCap: clampCost(trip.totalBudgetCap),
        categoryCaps: sanitizeCategoryCaps(trip.categoryCaps),
        startDate: clampText(trip.startDate, FIELD_LIMITS.dateMax),
        endDate: clampText(trip.endDate, FIELD_LIMITS.dateMax),
        mapStyle: normalizeMapStyle(trip.mapStyle),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: clampText(trip.title, FIELD_LIMITS.tripTitleMax) || 'Untitled Trip',
        description: clampText(trip.description, FIELD_LIMITS.tripDescriptionMax),
        homeCurrency: normalizeCurrency(trip.homeCurrency, 'USD'),
        totalBudgetCap: clampCost(trip.totalBudgetCap),
        categoryCaps: sanitizeCategoryCaps(trip.categoryCaps),
        startDate: clampText(trip.startDate, FIELD_LIMITS.dateMax),
        endDate: clampText(trip.endDate, FIELD_LIMITS.dateMax),
        mapStyle: normalizeMapStyle(trip.mapStyle),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteTripCascade(uid: string, tripId: string): Promise<void> {
  const basePath = `users/${uid}/trips/${tripId}`;
  try {
    const [citiesSnap, legsSnap, pinsSnap] = await Promise.all([
      getDocs(query(collection(db, `${basePath}/cities`), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, `${basePath}/legs`), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, `${basePath}/pins`), where('ownerId', '==', uid), limit(250))),
    ]);

    const refs = [
      ...citiesSnap.docs.map((d) => d.ref),
      ...legsSnap.docs.map((d) => d.ref),
      ...pinsSnap.docs.map((d) => d.ref),
      doc(db, basePath),
    ];

    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      for (const r of refs.slice(i, i + 400)) {
        batch.delete(r);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, basePath);
  }
}

export async function saveCityDoc(uid: string, city: CityStop, isNew: boolean): Promise<void> {
  const path = `users/${uid}/trips/${city.tripId}/cities/${city.id}`;
  const ref = doc(db, path);
  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        tripId: city.tripId,
        name: clampText(city.name, FIELD_LIMITS.cityNameMax) || 'City',
        country: clampText(city.country, FIELD_LIMITS.countryMax),
        latitude: clampLat(city.latitude),
        longitude: clampLng(city.longitude),
        order: clampInt(city.order, 0, 500, 0),
        nights: clampInt(city.nights, 0, FIELD_LIMITS.maxNights, 2),
        arrivalDate: clampText(city.arrivalDate, FIELD_LIMITS.dateMax),
        notes: clampText(city.notes, FIELD_LIMITS.cityNotesMax),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clampText(city.name, FIELD_LIMITS.cityNameMax) || 'City',
        country: clampText(city.country, FIELD_LIMITS.countryMax),
        latitude: clampLat(city.latitude),
        longitude: clampLng(city.longitude),
        order: clampInt(city.order, 0, 500, 0),
        nights: clampInt(city.nights, 0, FIELD_LIMITS.maxNights, 2),
        arrivalDate: clampText(city.arrivalDate, FIELD_LIMITS.dateMax),
        notes: clampText(city.notes, FIELD_LIMITS.cityNotesMax),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeCityDoc(uid: string, tripId: string, cityId: string): Promise<void> {
  const path = `users/${uid}/trips/${tripId}/cities/${cityId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveLegDoc(uid: string, leg: TransitLeg): Promise<void> {
  const path = `users/${uid}/trips/${leg.tripId}/legs/${leg.id}`;
  try {
    await setDoc(doc(db, path), {
      ownerId: uid,
      tripId: leg.tripId,
      fromCityId: leg.fromCityId,
      toCityId: leg.toCityId,
      mode: normalizeTransportMode(leg.mode),
      cost: clampCost(leg.cost),
      currency: normalizeCurrency(leg.currency, 'USD'),
      durationText: clampText(leg.durationText, FIELD_LIMITS.durationTextMax),
      carrier: clampText(leg.carrier, FIELD_LIMITS.carrierMax),
      notes: clampText(leg.notes, FIELD_LIMITS.legNotesMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeLegDoc(uid: string, tripId: string, legId: string): Promise<void> {
  const path = `users/${uid}/trips/${tripId}/legs/${legId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function savePinDoc(uid: string, pin: CityPin, isNew: boolean): Promise<void> {
  const path = `users/${uid}/trips/${pin.tripId}/pins/${pin.id}`;
  const ref = doc(db, path);
  try {
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        tripId: pin.tripId,
        cityId: pin.cityId,
        title: clampText(pin.title, FIELD_LIMITS.pinTitleMax) || 'Pinned Place',
        category: normalizePinCategory(pin.category),
        latitude: clampLat(pin.latitude),
        longitude: clampLng(pin.longitude),
        address: clampText(pin.address, FIELD_LIMITS.addressMax),
        notes: clampText(pin.notes, FIELD_LIMITS.pinNotesMax),
        cost: clampCost(pin.cost),
        currency: normalizeCurrency(pin.currency, 'USD'),
        dayNumber: clampInt(pin.dayNumber, 1, FIELD_LIMITS.maxDayNumber, 1),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: clampText(pin.title, FIELD_LIMITS.pinTitleMax) || 'Pinned Place',
        category: normalizePinCategory(pin.category),
        latitude: clampLat(pin.latitude),
        longitude: clampLng(pin.longitude),
        address: clampText(pin.address, FIELD_LIMITS.addressMax),
        notes: clampText(pin.notes, FIELD_LIMITS.pinNotesMax),
        cost: clampCost(pin.cost),
        currency: normalizeCurrency(pin.currency, 'USD'),
        dayNumber: clampInt(pin.dayNumber, 1, FIELD_LIMITS.maxDayNumber, 1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removePinDoc(uid: string, tripId: string, pinId: string): Promise<void> {
  const path = `users/${uid}/trips/${tripId}/pins/${pinId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function uploadLocalDatasetToCloud(
  uid: string,
  dataset: TravelDataset,
): Promise<number> {
  let count = 0;
  for (const trip of dataset.trips) {
    await saveTripDoc(uid, trip, true);
    count += 1;
    const tripCities = dataset.cities.filter((c) => c.tripId === trip.id);
    const tripLegs = dataset.legs.filter((l) => l.tripId === trip.id);
    const tripPins = dataset.pins.filter((p) => p.tripId === trip.id);

    const ops: Promise<void>[] = [
      ...tripCities.map((c) => saveCityDoc(uid, c, true)),
      ...tripLegs.map((l) => saveLegDoc(uid, l)),
      ...tripPins.map((p) => savePinDoc(uid, p, true)),
    ];
    await Promise.all(ops);
  }
  return count;
}

export async function hasAnyCloudTrips(uid: string): Promise<boolean> {
  const path = `users/${uid}/trips`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(1)),
    );
    return !snap.empty;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
