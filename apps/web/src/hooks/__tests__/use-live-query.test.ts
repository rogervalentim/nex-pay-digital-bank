import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook } from '@testing-library/react';
import { FirebaseError } from 'firebase/app';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';

import { useLiveQuery, type LiveSource } from '@/hooks/use-live-query';

type Next = (snapshot: { docs: { id: string }[] }) => void;
type OnError = (error: unknown) => void;

let listeners: { query: unknown; next: Next; error: OnError }[];
const unsubscribe = jest.fn();

jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'fake-db' }) }));
jest.mock('firebase/firestore', () => ({
  onSnapshot: (query: unknown, next: Next, error: OnError) => {
    listeners.push({ query, next, error });
    return unsubscribe;
  },
}));

/** Fonte estável: documentos com id "invalid" são descartados pelo parse. */
const source: LiveSource<string> = {
  query: (db) => ({ db, name: 'items' }) as never,
  parse: (doc: QueryDocumentSnapshot<DocumentData>) => (doc.id === 'invalid' ? null : doc.id),
};

beforeEach(() => {
  listeners = [];
  unsubscribe.mockClear();
});

describe('useLiveQuery', () => {
  it('começa carregando e assina a query uma única vez', () => {
    const { result, rerender } = renderHook(() => useLiveQuery(source));
    rerender();
    expect(result.current).toEqual({ status: 'loading', data: [], error: null });
    expect(listeners).toHaveLength(1);
    expect(listeners[0]?.query).toEqual({ db: 'fake-db', name: 'items' });
  });

  it('publica os documentos válidos a cada snapshot', () => {
    const { result } = renderHook(() => useLiveQuery(source));
    act(() => listeners[0]?.next({ docs: [{ id: 'a' }, { id: 'invalid' }, { id: 'b' }] }));
    expect(result.current).toEqual({ status: 'ready', data: ['a', 'b'], error: null });

    act(() => listeners[0]?.next({ docs: [{ id: 'c' }] }));
    expect(result.current.data).toEqual(['c']);
  });

  it('traduz erros e mantém os últimos dados conhecidos', () => {
    const { result } = renderHook(() => useLiveQuery(source));
    act(() => listeners[0]?.next({ docs: [{ id: 'a' }] }));
    act(() => listeners[0]?.error(new FirebaseError('permission-denied', 'denied')));
    expect(result.current).toEqual({
      status: 'error',
      data: ['a'],
      error: 'Você não tem permissão para esta operação.',
    });
  });

  it('cancela o listener ao desmontar', () => {
    const { unmount } = renderHook(() => useLiveQuery(source));
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
