import { z } from 'zod';

import type { AuditLog } from '../types/audit';
import { isoDateTimeSchema, positiveCentsSchema } from './common';

export const auditActionSchema = z.enum([
  'KYC_APPROVED',
  'KYC_REJECTED',
  'CREDIT_APPROVED',
  'CREDIT_REJECTED',
]);

/** Validação do documento `audit_logs/{id}` no Firestore. */
export const auditLogSchema = z.object({
  id: z.string().min(1),
  action: auditActionSchema,
  targetId: z.string().min(1),
  accountId: z.string().min(1),
  accountName: z.string().trim().min(1),
  analystId: z.string().min(1),
  analystLabel: z.string().trim().min(1),
  amount: positiveCentsSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  createdAt: isoDateTimeSchema,
}) satisfies z.ZodType<AuditLog>;
