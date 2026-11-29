'use client';

import {
  onSnapshot,
  type DocumentData,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useEffect, useState } from 'react';

import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';

/**
 * Fonte de dados em tempo real. Declare como constante de módulo (identidade estável)
 * para que o hook não reabra o listener a cada render.
 */
export interface LiveSource<T> {
  query: (db: Firestore) => Query<DocumentData>;
  parse: (snapshot: QueryDocumentSnapshot<DocumentData>) => T | null;
}

export type LiveQueryState<T> =
  | { status: 'loading'; data: readonly T[]; error: null }
  | { status: 'ready'; data: readonly T[]; error: null }
  | { status: 'error'; data: readonly T[]; error: string };

/** Assina uma query com `onSnapshot`, validando cada documento com `source.parse`. */
export function useLiveQuery<T>(source: LiveSource<T>): LiveQueryState<T> {
  const [state, setState] = useState<LiveQueryState<T>>({
    status: 'loading',
    data: [],
    error: null,
  });

  useEffect(() => {
    const { db } = getFirebase();
    return onSnapshot(
      source.query(db),
      (snapshot) => {
        const data = snapshot.docs
          .map((doc) => source.parse(doc))
          .filter((item): item is T => item !== null);
        setState({ status: 'ready', data, error: null });
      },
      (error) => {
        setState((prev) => ({ status: 'error', data: prev.data, error: toUserMessage(error) }));
      },
    );
  }, [source]);

  return state;
}
