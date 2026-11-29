import { z } from 'zod';

import { BRAZILIAN_STATES } from '../constants';
import type { UserAccount } from '../types/user';
import {
  cepInputSchema,
  centsSchema,
  cpfInputSchema,
  emailSchema,
  isoDateTimeSchema,
  phoneInputSchema,
  positiveCentsSchema,
  storedCepSchema,
  storedCpfSchema,
  storedPhoneSchema,
} from './common';

export const accountStatusSchema = z.enum(['PENDING_KYC', 'APPROVED', 'REJECTED']);

export const brazilianStateSchema = z.enum(BRAZILIAN_STATES, { error: 'UF inválida' });

const fullNameSchema = z
  .string()
  .trim()
  .min(5, 'Informe o nome completo')
  .max(120, 'Nome muito longo')
  .refine((name) => name.split(/\s+/).length >= 2, 'Informe nome e sobrenome');

// ───────────────────── Documento persistido ─────────────────────

export const addressSchema = z.object({
  cep: storedCepSchema,
  street: z.string().trim().min(1),
  number: z.string().trim().min(1),
  neighborhood: z.string().trim().min(1),
  city: z.string().trim().min(1),
  state: brazilianStateSchema,
});

/** Validação do documento `users/{uid}` no Firestore. */
export const userAccountSchema = z.object({
  uid: z.string().min(1),
  fullName: fullNameSchema,
  cpf: storedCpfSchema,
  email: emailSchema,
  phone: storedPhoneSchema,
  address: addressSchema,
  kycDocumentUrl: z.url().optional(),
  accountStatus: accountStatusSchema,
  rejectionReason: z.string().trim().min(1).optional(),
  balance: centsSchema,
  lastCreditTransactionId: z.string().min(1).optional(),
  lastDebitTransactionId: z.string().min(1).optional(),
  monthlyIncome: centsSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
}) satisfies z.ZodType<UserAccount>;

// ──────────────────── Formulários de onboarding ─────────────────

/** Etapa 1 — dados pessoais. */
export const onboardingPersonalDataSchema = z.object({
  fullName: fullNameSchema,
  cpf: cpfInputSchema,
  email: emailSchema,
  phone: phoneInputSchema,
  monthlyIncome: positiveCentsSchema,
});

/** Etapa 2 — endereço (preenchido via ViaCEP + número informado pelo usuário). */
export const onboardingAddressSchema = z.object({
  cep: cepInputSchema,
  street: z.string().trim().min(1, 'Informe o logradouro'),
  number: z.string().trim().min(1, 'Informe o número').max(10, 'Número muito longo'),
  neighborhood: z.string().trim().min(1, 'Informe o bairro'),
  city: z.string().trim().min(1, 'Informe a cidade'),
  state: brazilianStateSchema,
});

/** Cadastro completo (todas as etapas). */
export const onboardingSchema = onboardingPersonalDataSchema.extend({
  address: onboardingAddressSchema,
});

// ─────────────────────── Decisão de KYC ─────────────────────────

/** Formulário de reprovação de KYC (motivo obrigatório). */
export const kycRejectionSchema = z.object({
  rejectionReason: z
    .string()
    .trim()
    .min(10, 'Descreva o motivo da reprovação (mín. 10 caracteres)')
    .max(500, 'Máximo de 500 caracteres'),
});

/** Decisão do analista: reprovação exige motivo. */
export const kycDecisionSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVED') }),
  kycRejectionSchema.extend({ decision: z.literal('REJECTED') }),
]);

export type KycRejectionInput = z.input<typeof kycRejectionSchema>;
export type KycRejection = z.output<typeof kycRejectionSchema>;

export type OnboardingPersonalDataInput = z.input<typeof onboardingPersonalDataSchema>;
export type OnboardingPersonalData = z.output<typeof onboardingPersonalDataSchema>;
export type OnboardingAddressInput = z.input<typeof onboardingAddressSchema>;
export type OnboardingAddress = z.output<typeof onboardingAddressSchema>;
export type OnboardingInput = z.input<typeof onboardingSchema>;
export type OnboardingData = z.output<typeof onboardingSchema>;
export type KycDecision = z.output<typeof kycDecisionSchema>;
