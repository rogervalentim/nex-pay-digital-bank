/**
 * Valor monetário inteiro em centavos (ex: 150000 = R$ 1.500,00).
 * Alias semântico: deixa explícito na assinatura que o número é em centavos.
 */
export type Cents = number;

/** Data/hora no formato ISO 8601 (ex: 2026-11-28T15:30:00.000Z). */
export type ISODateString = string;

/** Resultado discriminado para validações de domínio sem exceções. */
export type Result<T, E extends string = string> =
  { ok: true; value: T } | { ok: false; error: E; message: string };
