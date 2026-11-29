import {
  consignadoRequestSchema,
  transactionSchema,
  userAccountSchema,
  type ConsignadoRequest,
  type Transaction,
  type UserAccount,
} from '@nexpay/shared';
import type { DocumentData, DocumentSnapshot } from 'firebase/firestore';
import type { z } from 'zod';

export const COLLECTIONS = {
  users: 'users',
  transactions: 'transactions',
  consignadoRequests: 'consignado_requests',
} as const;

/**
 * Valida o documento com o esquema compartilhado. Documentos fora do contrato são
 * descartados (com aviso no console) em vez de quebrar a tela.
 */
function parseWith<T>(
  schema: z.ZodType<T>,
  snapshot: DocumentSnapshot<DocumentData>,
  idField: 'id' | 'uid',
): T | null {
  const data = snapshot.data();
  if (!data) return null;
  const result = schema.safeParse({ ...data, [idField]: snapshot.id });
  if (!result.success) {
    console.warn(
      `[firestore] Documento inválido ignorado: ${snapshot.ref.path}`,
      result.error.issues,
    );
    return null;
  }
  return result.data;
}

export const parseUser = (snap: DocumentSnapshot<DocumentData>): UserAccount | null =>
  parseWith(userAccountSchema, snap, 'uid');

export const parseTransaction = (snap: DocumentSnapshot<DocumentData>): Transaction | null =>
  parseWith(transactionSchema, snap, 'id');

export const parseConsignadoRequest = (
  snap: DocumentSnapshot<DocumentData>,
): ConsignadoRequest | null => parseWith(consignadoRequestSchema, snap, 'id');
