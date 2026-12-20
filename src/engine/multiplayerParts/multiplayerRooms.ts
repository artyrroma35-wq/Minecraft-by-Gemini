import {
  collection,
  doc,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  writeBatch,
  type QueryConstraint,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeCloudRoomCode,
} from '../../firebase';
import {
  FIRESTORE_SAFE_BATCH_LIMIT,
  ROOMS_PAGE_SIZE,
  isMissingIndexError,
} from '../firestoreSyncHelpers';

import type { CloudRoomPageCursor, CloudRoomPageResult, CloudRoomSummary } from './multiplayerAvatar';
import { asTimestamp, tsToMs } from './multiplayerAvatar';

export async function listUserRoomsPageHelper(
    cursor: CloudRoomPageCursor | null = null,
    pageSize = ROOMS_PAGE_SIZE,
  ): Promise<CloudRoomPageResult> {
    const user = auth.currentUser;
    if (!user) return { items: [], nextCursor: null, hasMore: false };

    const uid = user.uid;
    const safePageSize = Math.max(1, Math.min(25, Math.trunc(pageSize)));
    const path = `users/${uid}/rooms`;
    const roomsCol = collection(db, 'users', uid, 'rooms');

    const mapDoc = (docSnap: { id: string; data: () => Record<string, unknown> }): CloudRoomSummary | null => {
      const d = docSnap.data();
      if (typeof d.roomId !== 'string') return null;
      return {
        roomId: d.roomId,
        seed: typeof d.seed === 'string' ? d.seed : 'MINECRAFT-42',
        hostName: typeof d.hostName === 'string' ? d.hostName : 'Игрок',
        hostUid: typeof d.hostUid === 'string' ? d.hostUid : uid,
        isPublic: Boolean(d.isPublic),
        updatedAtMs: tsToMs(d.updatedAt),
      };
    };

    try {
      const constraints: QueryConstraint[] = [
        where('hostUid', '==', uid),
        orderBy('updatedAt', 'desc'),
        orderBy(documentId(), 'asc'),
        limit(safePageSize + 1),
      ];
      if (cursor) {
        constraints.push(startAfter(cursor.updatedAt, cursor.docId));
      }

      const snap = await getDocs(query(roomsCol, ...constraints));
      const hasMore = snap.docs.length > safePageSize;
      const pageDocs = hasMore ? snap.docs.slice(0, safePageSize) : snap.docs;

      const items: CloudRoomSummary[] = [];
      for (const docSnap of pageDocs) {
        const mapped = mapDoc(docSnap);
        if (mapped) items.push(mapped);
      }

      const lastDoc = pageDocs[pageDocs.length - 1];
      const lastTs = lastDoc ? asTimestamp(lastDoc.data().updatedAt) : null;
      const nextCursor = hasMore && lastDoc && lastTs ? { updatedAt: lastTs, docId: lastDoc.id } : null;

      return { items, nextCursor, hasMore };
    } catch (error) {
      // Graceful fallback only while composite index in firestore.indexes.json is still building
      if (isMissingIndexError(error) && !cursor) {
        console.warn('Firestore composite index for rooms is still building; falling back to bounded unsorted read.', error);
        try {
          const fallbackSnap = await getDocs(
            query(roomsCol, where('hostUid', '==', uid), limit(safePageSize)),
          );
          const items: CloudRoomSummary[] = [];
          fallbackSnap.forEach((docSnap) => {
            const mapped = mapDoc(docSnap);
            if (mapped) items.push(mapped);
          });
          items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
          return { items, nextCursor: null, hasMore: false };
        } catch (fallbackErr) {
          handleFirestoreError(fallbackErr, OperationType.LIST, path);
        }
      }
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }

  /** Convenience wrapper returning the first bounded page of the user's cloud rooms */
export async function listPublicRoomsHelper(): Promise<CloudRoomSummary[]> {
  const page = await listUserRoomsPageHelper(null, ROOMS_PAGE_SIZE);
  return page.items;
}

/**
 * Deletes a user-owned cloud room and its subcollections using paginated WriteBatch commits.
 * Under strict owner-only rules, the only player doc is players/{uid}, so we batch-delete it
 * together with the room document instead of running an extra LIST query.
 */
export async function deleteUserRoomHelper(roomId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const uid = user.uid;
  const cleanRoom = sanitizeCloudRoomCode(roomId);
  const roomPath = `users/${uid}/rooms/${cleanRoom}`;

  const purgeSubcollection = async (
    subName: 'blocks' | 'messages',
    ownerField: 'authorUid' | 'senderUid',
  ): Promise<void> => {
    const subPath = `${roomPath}/${subName}`;
    const colRef = collection(db, 'users', uid, 'rooms', cleanRoom, subName);
    let keepGoing = true;
    while (keepGoing) {
      try {
        const snap = await getDocs(
          query(colRef, where(ownerField, '==', uid), limit(FIRESTORE_SAFE_BATCH_LIMIT)),
        );
        if (snap.empty) {
          keepGoing = false;
          break;
        }
        const batch = writeBatch(db);
        snap.forEach((docSnap) => batch.delete(docSnap.ref));
        await batch.commit();
        keepGoing = snap.docs.length === FIRESTORE_SAFE_BATCH_LIMIT;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, subPath);
      }
    }
  };

  await purgeSubcollection('blocks', 'authorUid');
  await purgeSubcollection('messages', 'senderUid');

  try {
    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, 'users', uid, 'rooms', cleanRoom, 'players', uid));
    finalBatch.delete(doc(db, 'users', uid, 'rooms', cleanRoom));
    await finalBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, roomPath);
  }
}


