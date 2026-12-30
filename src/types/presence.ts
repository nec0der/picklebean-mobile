import type { Timestamp } from 'firebase/firestore';

export const PRESENCE_DURATION_MINUTES = 90;

export type PresenceType = 'present' | 'incoming';

export interface CourtPresence {
  id: string;        // userId (doc ID = userId)
  courtId: string;
  courtName: string;
  userId: string;
  displayName: string; // username — for "Sarah and 6 others" display
  photoURL: string;  // empty string '' is safe — shows placeholder
  checkedInAt: Timestamp;
  activatesAt: Timestamp; // = checkedInAt for "Now", future for "+30m"/"+1hr"
  expiresAt: Timestamp;   // activatesAt + 90 min
  // displayType is NOT stored in Firestore — derived client-side:
  // activatesAt.toMillis() <= Date.now() ? 'present' : 'incoming'
}

export interface CourtPresenceWithDisplay extends CourtPresence {
  displayType: PresenceType;
}
