import type { Auth } from 'firebase-admin/auth';
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import type { Storage } from 'firebase-admin/storage';

import type { DemoDataset } from './demo-data';
import { buildDemoDocumentPdf } from './document';

export const COLLECTIONS = {
  users: 'users',
  transactions: 'transactions',
  consignadoRequests: 'consignado_requests',
  auditLogs: 'audit_logs',
  config: 'config',
} as const;

/** Limite do operador `in` do Firestore. */
const IN_QUERY_LIMIT = 30;

export interface AdminServices {
  auth: Auth;
  db: Firestore;
  storage: Storage;
  bucket: string;
}

export interface ResetSummary {
  documents: number;
  files: number;
  authUsers: number;
}

export interface SeedSummary extends ResetSummary {
  clients: number;
  analysts: number;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export function seedUids(dataset: DemoDataset): { clients: string[]; analysts: string[] } {
  return {
    clients: dataset.clients.map((c) => c.account.uid),
    analysts: dataset.analysts.map((a) => a.uid),
  };
}

/**
 * Remove tudo o que pertence às contas seed-*: inclusive o que foi criado durante a
 * demonstração (Pix enviados, propostas, decisões). Contas reais não são tocadas.
 */
export async function resetSeedData(
  services: AdminServices,
  dataset: DemoDataset,
): Promise<ResetSummary> {
  const { clients, analysts } = seedUids(dataset);
  const { db } = services;
  const refs = new Map<string, DocumentReference>();

  // Só contas que existem: o resumo do reset informa o que de fato foi removido.
  const accounts = await db.getAll(
    ...clients.map((uid) => db.collection(COLLECTIONS.users).doc(uid)),
  );
  for (const snapshot of accounts) if (snapshot.exists) refs.set(snapshot.ref.path, snapshot.ref);

  const ownedCollections = [
    COLLECTIONS.transactions,
    COLLECTIONS.consignadoRequests,
    COLLECTIONS.auditLogs,
  ];
  for (const collection of ownedCollections) {
    for (const ids of chunk(clients, IN_QUERY_LIMIT)) {
      const snapshot = await db.collection(collection).where('accountId', 'in', ids).get();
      for (const doc of snapshot.docs) refs.set(doc.ref.path, doc.ref);
    }
  }

  const writer = db.bulkWriter();
  for (const ref of refs.values()) void writer.delete(ref);
  await writer.close();

  const bucket = services.storage.bucket(services.bucket);
  let files = 0;
  for (const uid of clients) {
    const [found] = await bucket.getFiles({ prefix: `kyc/${uid}/` });
    await Promise.all(found.map((file) => file.delete({ ignoreNotFound: true })));
    files += found.length;
  }

  // deleteUsers conta como sucesso até uid inexistente: busca antes os logins reais.
  const { users } = await services.auth.getUsers([...clients, ...analysts].map((uid) => ({ uid })));
  const existing = users.map((user) => user.uid);
  if (existing.length > 0) await services.auth.deleteUsers(existing);
  return { documents: refs.size, files, authUsers: existing.length };
}

async function upsertAuthUser(
  auth: Auth,
  user: { uid: string; email: string; displayName: string },
  password: string,
): Promise<void> {
  const properties = {
    email: user.email,
    displayName: user.displayName,
    password,
    emailVerified: true,
  };
  try {
    await auth.updateUser(user.uid, properties);
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
    await auth.createUser({ uid: user.uid, ...properties });
  }
}

/** Recria o cenário de demonstração do zero (reset + gravação). */
export async function seedDemoData(
  services: AdminServices,
  dataset: DemoDataset,
  options: { password: string; enableDemoAccess: boolean },
): Promise<SeedSummary> {
  const reset = await resetSeedData(services, dataset);
  const { auth, db } = services;

  for (const analyst of dataset.analysts) {
    await upsertAuthUser(auth, analyst, options.password);
    await auth.setCustomUserClaims(analyst.uid, { role: 'analyst' });
  }
  for (const { account } of dataset.clients) {
    await upsertAuthUser(
      auth,
      { uid: account.uid, email: account.email, displayName: account.fullName },
      options.password,
    );
  }

  const bucket = services.storage.bucket(services.bucket);
  for (const document of dataset.documents) {
    const owner = dataset.clients.find((c) => c.account.uid === document.uid)?.account;
    if (!owner) throw new Error(`Documento sem conta: ${document.objectPath}`);
    await bucket.file(document.objectPath).save(buildDemoDocumentPdf(owner.fullName, owner.cpf), {
      contentType: document.contentType,
      resumable: false,
      metadata: { metadata: { firebaseStorageDownloadTokens: document.token } },
    });
  }

  const writer = db.bulkWriter();
  for (const { account } of dataset.clients) {
    const { uid, ...data } = account;
    void writer.set(db.collection(COLLECTIONS.users).doc(uid), data);
  }
  for (const { id, ...data } of dataset.transactions) {
    void writer.set(db.collection(COLLECTIONS.transactions).doc(id), { id, ...data });
  }
  for (const { id, ...data } of dataset.consignadoRequests) {
    void writer.set(db.collection(COLLECTIONS.consignadoRequests).doc(id), { id, ...data });
  }
  for (const { id, ...data } of dataset.auditLogs) {
    void writer.set(db.collection(COLLECTIONS.auditLogs).doc(id), { id, ...data });
  }
  if (options.enableDemoAccess) {
    void writer.set(db.collection(COLLECTIONS.config).doc('demo'), { enabled: true });
  }
  await writer.close();

  return {
    ...reset,
    clients: dataset.clients.length,
    analysts: dataset.analysts.length,
  };
}
