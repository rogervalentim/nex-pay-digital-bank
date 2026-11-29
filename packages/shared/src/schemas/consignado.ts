import { z } from 'zod';

import { CONSIGNADO_ALLOWED_INSTALLMENTS } from '../constants';
import type { Cents } from '../types/common';
import type { ConsignadoRequest } from '../types/consignado';
import { isValidMonthlyRate, validateConsignadoProposal } from '../domain/consignado';
import { isoDateTimeSchema, positiveCentsSchema, storedCpfSchema } from './common';

export const loanStatusSchema = z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED']);

export const installmentsSchema = z.literal(CONSIGNADO_ALLOWED_INSTALLMENTS, {
  error: `Prazo inválido. Opções: ${CONSIGNADO_ALLOWED_INSTALLMENTS.join(', ')} meses`,
});

export const monthlyRateSchema = z
  .number()
  .refine(isValidMonthlyRate, 'Taxa mensal deve ser um decimal entre 0 e 1');

/** Validação do documento `consignado_requests/{id}` no Firestore. */
export const consignadoRequestSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1),
  userName: z.string().trim().min(1),
  userCpf: storedCpfSchema,
  requestedAmount: positiveCentsSchema,
  installments: installmentsSchema,
  monthlyInstallmentAmount: positiveCentsSchema,
  interestRateMonthly: monthlyRateSchema,
  status: loanStatusSchema,
  reviewedBy: z.string().min(1).optional(),
  reviewNotes: z.string().trim().max(1000).optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
}) satisfies z.ZodType<ConsignadoRequest>;

// ───────────────────── Formulário de proposta ───────────────────

export const consignadoProposalFormSchema = z.object({
  requestedAmount: positiveCentsSchema,
  installments: installmentsSchema,
});

export interface ConsignadoProposalSchemaContext {
  monthlyIncome: Cents;
  interestRateMonthly: number;
  committedInstallments?: Cents;
}

/**
 * Esquema de proposta com a regra de margem consignável aplicada.
 * Reaproveita `validateConsignadoProposal` — a regra existe em um único lugar.
 */
export function createConsignadoProposalSchema(context: ConsignadoProposalSchemaContext) {
  return consignadoProposalFormSchema.superRefine((data, ctx) => {
    const result = validateConsignadoProposal({ ...context, ...data });
    if (!result.ok) {
      ctx.addIssue({
        code: 'custom',
        path: result.error === 'INVALID_INSTALLMENTS' ? ['installments'] : ['requestedAmount'],
        message: result.message,
      });
    }
  });
}

/** Formulário de aprovação de crédito (observação opcional). */
export const creditApprovalSchema = z.object({
  reviewNotes: z.string().trim().max(1000, 'Máximo de 1000 caracteres').optional(),
});

/** Formulário de reprovação de crédito (justificativa obrigatória). */
export const creditRejectionSchema = z.object({
  reviewNotes: z
    .string()
    .trim()
    .min(10, 'Descreva o motivo da reprovação (mín. 10 caracteres)')
    .max(1000, 'Máximo de 1000 caracteres'),
});

/** Decisão do analista na mesa de crédito: reprovação exige justificativa. */
export const creditDecisionSchema = z.discriminatedUnion('decision', [
  creditApprovalSchema.extend({ decision: z.literal('APPROVED') }),
  creditRejectionSchema.extend({ decision: z.literal('REJECTED') }),
]);

export type CreditApprovalInput = z.input<typeof creditApprovalSchema>;
export type CreditApproval = z.output<typeof creditApprovalSchema>;
export type CreditRejectionInput = z.input<typeof creditRejectionSchema>;
export type CreditRejection = z.output<typeof creditRejectionSchema>;

export type ConsignadoProposalFormData = z.output<typeof consignadoProposalFormSchema>;
export type CreditDecision = z.output<typeof creditDecisionSchema>;
