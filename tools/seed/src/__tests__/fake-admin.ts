import type { AdminServices } from '../operations';

/**
 * Admin SDK em memória (Auth, Firestore e Storage) com o subconjunto da API usado pelo
 * seed. Permite testar seed e reset sem emuladores nem rede.
 */

export interface FakeAuthUser {
  uid: string;
  email: string;
  displayName: string;
  password: string;
  emailVerified: boolean;
  claims?: Record<string, unknown>;
}

export interface FakeFile {
  data: Buffer;
  contentType: string;
  token?: string;
}

export function createFakeAdmin(bucketName = 'demo-nexpay.appspot.com') {
  const docs = new Map<string, Record<string, unknown>>();
  const users = new Map<string, FakeAuthUser>();
  const buckets = new Map<string, Map<string, FakeFile>>([[bucketName, new Map()]]);
  const calls = { deleteUsers: [] as string[][] };

  const ref = (path: string) => ({ path });

  const collection = (name: string) => ({
    doc: (id: string) => ref(`${name}/${id}`),
    where: (field: string, op: string, values: string[]) => ({
      get: () => {
        if (op !== 'in') throw new Error(`operador não suportado: ${op}`);
        if (values.length > 30) throw new Error('o operador in aceita no máximo 30 valores');
        const matches = [...docs.entries()].filter(
          ([path, data]) => path.startsWith(`${name}/`) && values.includes(data[field] as string),
        );
        return Promise.resolve({ docs: matches.map(([path]) => ({ ref: ref(path) })) });
      },
    }),
  });

  const db = {
    collection,
    getAll: (...refs: { path: string }[]) =>
      Promise.resolve(refs.map((target) => ({ ref: target, exists: docs.has(target.path) }))),
    bulkWriter: () => {
      const pending: (() => void)[] = [];
      return {
        set: (target: { path: string }, data: Record<string, unknown>) => {
          pending.push(() => docs.set(target.path, structuredClone(data)));
          return Promise.resolve();
        },
        delete: (target: { path: string }) => {
          pending.push(() => docs.delete(target.path));
          return Promise.resolve();
        },
        close: () => {
          pending.forEach((op) => op());
          return Promise.resolve();
        },
      };
    },
  };

  const notFound = () => Object.assign(new Error('not found'), { code: 'auth/user-not-found' });

  const auth = {
    updateUser: (uid: string, props: Omit<FakeAuthUser, 'uid'>) => {
      const current = users.get(uid);
      if (!current) return Promise.reject(notFound());
      users.set(uid, { ...current, ...props });
      return Promise.resolve();
    },
    createUser: (props: FakeAuthUser) => {
      users.set(props.uid, { ...props });
      return Promise.resolve();
    },
    setCustomUserClaims: (uid: string, claims: Record<string, unknown>) => {
      const current = users.get(uid);
      if (!current) return Promise.reject(notFound());
      users.set(uid, { ...current, claims });
      return Promise.resolve();
    },
    getUsers: (identifiers: { uid: string }[]) =>
      Promise.resolve({
        users: identifiers.filter(({ uid }) => users.has(uid)).map(({ uid }) => ({ uid })),
        notFound: identifiers.filter(({ uid }) => !users.has(uid)),
      }),
    deleteUsers: (uids: string[]) => {
      calls.deleteUsers.push(uids);
      // Como o Admin SDK real: uid inexistente também conta como sucesso.
      for (const uid of uids) users.delete(uid);
      return Promise.resolve({ successCount: uids.length, failureCount: 0, errors: [] });
    },
  };

  const storage = {
    bucket: (name: string) => {
      const files = buckets.get(name);
      if (!files) throw new Error(`bucket inexistente: ${name}`);
      const file = (path: string) => ({
        name: path,
        save: (
          data: Buffer,
          options: {
            contentType: string;
            metadata: { metadata: { firebaseStorageDownloadTokens: string } };
          },
        ) => {
          files.set(path, {
            data,
            contentType: options.contentType,
            token: options.metadata.metadata.firebaseStorageDownloadTokens,
          });
          return Promise.resolve();
        },
        delete: () => {
          files.delete(path);
          return Promise.resolve();
        },
      });
      return {
        file,
        getFiles: ({ prefix }: { prefix: string }) =>
          Promise.resolve([[...files.keys()].filter((p) => p.startsWith(prefix)).map(file)]),
      };
    },
  };

  const services = { auth, db, storage, bucket: bucketName } as unknown as AdminServices;
  return {
    services,
    docs,
    users,
    files: buckets.get(bucketName) as Map<string, FakeFile>,
    calls,
    auth,
  };
}

export type FakeAdmin = ReturnType<typeof createFakeAdmin>;
