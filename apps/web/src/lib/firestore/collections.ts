import {
  auditLogSchema,
  consignadoRequestSchema,
  userAccountSchema,
  type AuditLog,
  type ConsignadoRequest,
  type UserAccount,
} from '@nexpay/shared';
import type { DocumentData, DocumentSnapshot } from 'firebase/firestore';
import type { z } from 'zod';

export const COLLECTIONS = {
  users: 'users',
  transactions: 'transactions',
  consignadoRequests: 'consignado_requests',
  auditLogs: 'audit_logs',
} as const;

/**
 * IDs determinísticos: tornam as decisões idempotentes (uma segunda gravação
 * falha nas regras) e permitem que firestore.rules verifiquem, com existsAfter(),
 * que lançamento e auditoria foram gravados na mesma transação.
 */
export const DOC_IDS = {
  kycBonusTransaction: (uid: string) => `kyc-bonus-${uid}`,
  kycAudit: (uid: string) => `kyc-${uid}`,
  consignadoTransaction: (requestId: string) => `consignado-${requestId}`,
  creditAudit: (requestId: string) => `credit-${requestId}`,
} as const;

/**
 * Valida o documento com o esquema do pacote compartilhado. Documentos fora do
 * contrato são descartados (com aviso no console) em vez de quebrar a tela.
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

export const parseConsignadoRequest = (
  snap: DocumentSnapshot<DocumentData>,
): ConsignadoRequest | null => parseWith(consignadoRequestSchema, snap, 'id');

export const parseAuditLog = (snap: DocumentSnapshot<DocumentData>): AuditLog | null =>
  parseWith(auditLogSchema, snap, 'id');
