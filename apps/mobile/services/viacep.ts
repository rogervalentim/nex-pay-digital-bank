import { BRAZILIAN_STATES, sanitizeCEP } from '@nexpay/shared';
import { z } from 'zod';

import { DomainError } from '@/lib/errors';

const VIACEP_URL = 'https://viacep.com.br/ws';
const TIMEOUT_MS = 8_000;

/** Resposta da API ViaCEP (`/ws/{cep}/json/`). CEP inexistente retorna `{ erro: true }`. */
const viaCepResponseSchema = z.union([
  z.object({ erro: z.union([z.literal(true), z.literal('true')]) }),
  z.object({
    cep: z.string(),
    logradouro: z.string(),
    bairro: z.string(),
    localidade: z.string(),
    uf: z.enum(BRAZILIAN_STATES),
  }),
]);

export interface ViaCepAddress {
  cep: string;
  street: string;
  neighborhood: string;
  city: string;
  state: (typeof BRAZILIAN_STATES)[number];
}

/**
 * Consulta o endereço de um CEP. Retorna `null` se o CEP não existir;
 * lança `DomainError` em falha de rede ou resposta inesperada.
 */
export async function lookupCep(
  cep: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ViaCepAddress | null> {
  const digits = sanitizeCEP(cep);
  if (digits.length !== 8) throw new DomainError('Informe um CEP com 8 dígitos.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(`${VIACEP_URL}/${digits}/json/`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    // A ViaCEP responde 400 para CEP com formato inválido.
    if (response.status === 400) return null;
    if (!response.ok) throw new DomainError('Não foi possível consultar o CEP agora.');

    const parsed = viaCepResponseSchema.safeParse(await response.json());
    if (!parsed.success) throw new DomainError('Resposta inesperada do serviço de CEP.');
    if ('erro' in parsed.data) return null;

    const data = parsed.data;
    return {
      cep: digits,
      street: data.logradouro.trim(),
      neighborhood: data.bairro.trim(),
      city: data.localidade.trim(),
      state: data.uf,
    };
  } catch (error) {
    if (error instanceof DomainError) throw error;
    throw new DomainError('Não foi possível consultar o CEP. Verifique sua conexão.');
  } finally {
    clearTimeout(timeout);
  }
}
