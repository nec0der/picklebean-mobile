import {
  doc,
  writeBatch,
  Timestamp,
  serverTimestamp,
} from 'firebase/firestore';
import { firestore as db } from '@/config/firebase';
import { PRESENCE_DURATION_MINUTES } from '@/types/presence';
import type { UserDocument } from '@/types/user';

interface CheckInCourt {
  id: string;
  name: string;
}

interface CheckInUser {
  uid: string;
  photoURL: string | null;
}

export async function checkIn(
  court: CheckInCourt,
  user: CheckInUser,
  userDocument: UserDocument,
  delayMinutes: 0 | 30 | 60 = 0
): Promise<void> {
  const nowMs = Date.now();
  const activatesAt = Timestamp.fromMillis(nowMs + delayMinutes * 60_000);
  const expiresAt = Timestamp.fromMillis(
    activatesAt.toMillis() + PRESENCE_DURATION_MINUTES * 60_000
  );

  const photoURL =
    user.photoURL ||
    userDocument.profilePictureUrl ||
    userDocument.photoURL ||
    '';

  const presenceRef = doc(db, 'courts', court.id, 'presence', user.uid);
  const userRef = doc(db, 'users', user.uid);
  const courtRef = doc(db, 'courts', court.id);

  const batch = writeBatch(db);

  // Remove from old court if switching
  const previousCourtId = userDocument.currentPresence?.courtId;
  if (previousCourtId && previousCourtId !== court.id) {
    const oldPresenceRef = doc(db, 'courts', previousCourtId, 'presence', user.uid);
    batch.delete(oldPresenceRef);
  }

  // Write new presence doc (merge: false so re-tap always extends expiry)
  batch.set(presenceRef, {
    id: user.uid,
    courtId: court.id,
    courtName: court.name,
    userId: user.uid,
    displayName: userDocument.username || userDocument.displayName || '',
    photoURL,
    checkedInAt: Timestamp.now(),
    activatesAt,
    expiresAt,
  });

  // Update user's current court
  batch.update(userRef, { currentPresence: { courtId: court.id } });

  // Update court's lastActivityAt (merge: true — safe if court doc doesn't exist yet)
  batch.set(courtRef, { derived: { lastActivityAt: serverTimestamp() } }, { merge: true });

  await batch.commit();
}

export async function checkOut(courtId: string, userId: string): Promise<void> {
  const presenceRef = doc(db, 'courts', courtId, 'presence', userId);
  const userRef = doc(db, 'users', userId);

  const batch = writeBatch(db);
  batch.delete(presenceRef);
  batch.update(userRef, { currentPresence: null });
  await batch.commit();
}
