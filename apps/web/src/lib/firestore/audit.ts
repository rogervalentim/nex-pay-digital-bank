import type { AuditLog } from '@nexpay/shared';
import { collection, limit, orderBy, query } from 'firebase/firestore';

import type { LiveSource } from '@/hooks/use-live-query';

import { COLLECTIONS, parseAuditLog } from './collections';

/** Quantidade máxima de registros carregados (os filtros são aplicados no cliente). */
export const AUDIT_LOG_LIMIT = 500;

/** Decisões mais recentes primeiro. */
export const auditLogSource: LiveSource<AuditLog> = {
  query: (db) =>
    query(
      collection(db, COLLECTIONS.auditLogs),
      orderBy('createdAt', 'desc'),
      limit(AUDIT_LOG_LIMIT),
    ),
  parse: parseAuditLog,
};
