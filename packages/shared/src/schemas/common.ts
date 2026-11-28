import { z } from 'zod';

import {
  isValidBrazilianPhone,
  isValidCEP,
  isValidCPF,
  onlyDigits,
  sanitizeCEP,
  sanitizeCPF,
} from '../domain/documents';

/** Inteiro seguro ≥ 0 em centavos. */
export const centsSchema = z
  .number({ error: 'Valor deve ser numérico' })
  .int('Valor deve estar em centavos (inteiro)')
  .nonnegative('Valor não pode ser negativo')
  .max(Number.MAX_SAFE_INTEGER);

/** Inteiro seguro > 0 em centavos. */
export const positiveCentsSchema = centsSchema.positive('Informe um valor maior que zero');

export const isoDateTimeSchema = z.iso.datetime({ offset: true });

/** CPF já persistido (somente dígitos). */
export const storedCpfSchema = z
  .string()
  .regex(/^\d{11}$/, 'CPF deve conter 11 dígitos')
  .refine(isValidCPF, 'CPF inválido');

/** CPF de formulário: aceita máscara e normaliza para 11 dígitos. */
export const cpfInputSchema = z
  .string()
  .trim()
  .min(1, 'Informe o CPF')
  .transform(sanitizeCPF)
  .refine(isValidCPF, 'CPF inválido');

export const storedCepSchema = z.string().regex(/^\d{8}$/, 'CEP deve conter 8 dígitos');

/** CEP de formulário: aceita `00000-000` e normaliza para 8 dígitos. */
export const cepInputSchema = z
  .string()
  .trim()
  .refine(isValidCEP, 'CEP inválido')
  .transform(sanitizeCEP);

export const storedPhoneSchema = z
  .string()
  .regex(/^\d{10,11}$/, 'Telefone deve conter DDD + número')
  .refine(isValidBrazilianPhone, 'Telefone inválido');

/** Telefone de formulário: aceita máscara e normaliza para dígitos. */
export const phoneInputSchema = z
  .string()
  .trim()
  .refine(isValidBrazilianPhone, 'Telefone inválido')
  .transform(onlyDigits);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('E-mail inválido').max(254, 'E-mail muito longo'));
