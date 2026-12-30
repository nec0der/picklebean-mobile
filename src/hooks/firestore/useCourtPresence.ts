import { useEffect, useState } from 'react';
import {
  collection,
  onSnapshot,
  query,
  where,
  Timestamp,
} from 'firebase/firestore';
import { firestore as db } from '@/config/firebase';
import type { CourtPresence, CourtPresenceWithDisplay } from '@/types/presence';

interface UseCourtPresenceResult {
  presenceList: CourtPresenceWithDisplay[];
  isCurrentUserPresent: boolean;
  myPresence: CourtPresenceWithDisplay | null;
}

export function useCourtPresence(
  courtId: string | null,
  currentUserId: string,
  following: string[]
): UseCourtPresenceResult {
  const [presenceList, setPresenceList] = useState<CourtPresenceWithDisplay[]>([]);

  useEffect(() => {
    if (!courtId) {
      setPresenceList([]);
      return;
    }

    const presenceCol = collection(db, 'courts', courtId, 'presence');
    const q = query(presenceCol, where('expiresAt', '>', Timestamp.now()));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const now = Date.now();
      const docs: CourtPresenceWithDisplay[] = [];

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CourtPresence;

        // Privacy: only show self + people you follow
        if (data.userId !== currentUserId && !following.includes(data.userId)) {
          return;
        }

        docs.push({
          ...data,
          // Derive displayType client-side — NOT stored in Firestore
          displayType: data.activatesAt.toMillis() <= now ? 'present' : 'incoming',
        });
      });

      setPresenceList(docs);
    });

    return unsubscribe;
  }, [courtId, currentUserId, following]);

  const isCurrentUserPresent = presenceList.some(
    (p) => p.userId === currentUserId && p.displayType === 'present'
  );

  const myPresence = presenceList.find((p) => p.userId === currentUserId) ?? null;

  return { presenceList, isCurrentUserPresent, myPresence };
}
