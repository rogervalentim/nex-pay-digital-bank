import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useBalanceVisibility } from '@/hooks/use-balance-visibility';
import { useLiveQuery, type LiveSource } from '@/hooks/use-live-query';
import { fakeSnapshot } from '@/test/fake-firestore';

type Snapshot = { docs: ReturnType<typeof fakeSnapshot>[] };

const mockSnapshot = {
  subscriptions: 0,
  onNext: null as ((snap: Snapshot) => void) | null,
  onError: null as ((error: unknown) => void) | null,
  unsubscribe: jest.fn(),
};

jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'db' }) }));
jest.mock('firebase/firestore', () => ({
  onSnapshot: (
    _query: unknown,
    onNext: (snap: Snapshot) => void,
    onError: (e: unknown) => void,
  ) => {
    mockSnapshot.subscriptions += 1;
    mockSnapshot.onNext = onNext;
    mockSnapshot.onError = onError;
    return mockSnapshot.unsubscribe;
  },
}));

const source: LiveSource<{ id: string }> = {
  query: () => 'query' as never,
  parse: (snap) => {
    const data = snap.data();
    return data && typeof data.name === 'string' ? { id: snap.id } : null;
  },
};

beforeEach(async () => {
  mockSnapshot.subscriptions = 0;
  mockSnapshot.unsubscribe.mockClear();
  await AsyncStorage.clear();
});

describe('useLiveQuery', () => {
  it('assina uma vez, descarta documentos inválidos e cancela ao desmontar', async () => {
    const { result, rerender, unmount } = await renderHook(() => useLiveQuery(source));
    expect(result.current).toEqual({ status: 'loading', data: [], error: null });

    await act(async () => {
      mockSnapshot.onNext?.({
        docs: [fakeSnapshot('c/a', { name: 'A' }), fakeSnapshot('c/b', { name: 1 })],
      });
      await Promise.resolve();
    });
    expect(result.current).toEqual({ status: 'ready', data: [{ id: 'a' }], error: null });

    await rerender({});
    expect(mockSnapshot.subscriptions).toBe(1);

    await act(async () => {
      mockSnapshot.onError?.({ code: 'unavailable' });
      await Promise.resolve();
    });
    expect(result.current).toEqual({
      status: 'error',
      data: [{ id: 'a' }],
      error: 'Serviço indisponível no momento. Verifique sua conexão.',
    });

    await unmount();
    expect(mockSnapshot.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('useBalanceVisibility', () => {
  it('começa visível e persiste a preferência', async () => {
    const { result } = await renderHook(() => useBalanceVisibility());
    expect(result.current.hidden).toBe(false);

    await act(async () => {
      result.current.toggle();
      await Promise.resolve();
    });
    expect(result.current.hidden).toBe(true);
    await waitFor(async () =>
      expect(await AsyncStorage.getItem('nexpay:balance-hidden')).toBe('true'),
    );
  });

  it('restaura a preferência salva', async () => {
    await AsyncStorage.setItem('nexpay:balance-hidden', 'true');
    const { result } = await renderHook(() => useBalanceVisibility());
    await waitFor(() => expect(result.current.hidden).toBe(true));
  });

  it('ignora falha de leitura do armazenamento', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('indisponível'));
    const { result } = await renderHook(() => useBalanceVisibility());
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.hidden).toBe(false);
  });
});
