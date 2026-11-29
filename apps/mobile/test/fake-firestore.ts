import type { DocumentData } from 'firebase/firestore';

/**
 * Firestore em memória para testar as transações sem rede nem emulador.
 * Use junto com um `jest.mock('firebase/firestore', ...)` que delega
 * `doc` → `{ path }`, `runTransaction` → `store.runTransaction` etc.
 */

export interface FakeRef {
  path: string;
}

export interface FakeSnapshot {
  id: string;
  ref: FakeRef;
  exists: () => boolean;
  data: () => DocumentData | undefined;
}

export interface FakeWrite {
  op: 'set' | 'update';
  path: string;
  data: DocumentData;
}

export function fakeSnapshot(path: string, data: DocumentData | undefined): FakeSnapshot {
  return {
    id: path.split('/').pop() ?? '',
    ref: { path },
    exists: () => data !== undefined,
    data: () => data,
  };
}

export function createFakeStore(initial: Record<string, DocumentData> = {}) {
  const docs = new Map<string, DocumentData>(Object.entries(initial));
  const writes: FakeWrite[] = [];

  const tx = {
    get: (ref: FakeRef) => Promise.resolve(fakeSnapshot(ref.path, docs.get(ref.path))),
    update: (ref: FakeRef, data: DocumentData) => {
      writes.push({ op: 'update', path: ref.path, data });
      return tx;
    },
    set: (ref: FakeRef, data: DocumentData) => {
      writes.push({ op: 'set', path: ref.path, data });
      return tx;
    },
  };

  return {
    docs,
    writes,
    /** Executa a função da transação com o `tx` falso (writes só são registrados). */
    runTransaction: <T>(_db: unknown, fn: (transaction: typeof tx) => Promise<T>) => fn(tx),
    getDoc: (ref: FakeRef) => Promise.resolve(fakeSnapshot(ref.path, docs.get(ref.path))),
    writeTo: (path: string) => writes.find((w) => w.path === path),
  };
}

export type FakeStore = ReturnType<typeof createFakeStore>;
