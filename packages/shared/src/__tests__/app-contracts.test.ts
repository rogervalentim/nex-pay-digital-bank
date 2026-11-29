import { describe, expect, it } from '@jest/globals';

import { formatPixKey, parsePixKey } from '../domain/pix';
import { PIX_KEY_TYPE_LABELS } from '../labels';
import { newPasswordSchema, userAccountSchema } from '../schemas';
import type { ParsedPixKey, PixKeyType } from '../types/pix';
import { userAccountFixture } from './fixtures';

const key = (raw: string): ParsedPixKey => {
  const parsed = parsePixKey(raw);
  if (!parsed) throw new Error(`chave inválida no teste: ${raw}`);
  return parsed;
};

describe('formatPixKey', () => {
  it.each([
    ['52998224725', '529.982.247-25', '***.982.247-**'],
    ['11222333000181', '11.222.333/0001-81', '11.222.333/0001-81'],
    ['+5511987654321', '+55 (11) 98765-4321', '+55 (11) 98765-4321'],
    ['+551133334444', '+55 (11) 3333-4444', '+55 (11) 3333-4444'],
    ['Ana@Example.com', 'ana@example.com', 'ana@example.com'],
    [
      '123e4567-e89b-42d3-a456-426614174000',
      '123e4567-e89b-42d3-a456-426614174000',
      '123e4567-e89b-42d3-a456-426614174000',
    ],
  ])('%s → %s (mascarado: %s)', (raw, formatted, masked) => {
    expect(formatPixKey(key(raw))).toBe(formatted);
    expect(formatPixKey(key(raw), { masked: true })).toBe(masked);
  });
});

describe('PIX_KEY_TYPE_LABELS', () => {
  it('rotula todos os tipos de chave', () => {
    const types: PixKeyType[] = ['CPF', 'CNPJ', 'EMAIL', 'PHONE', 'EVP'];
    expect(Object.keys(PIX_KEY_TYPE_LABELS).sort()).toEqual([...types].sort());
    expect(PIX_KEY_TYPE_LABELS.EVP).toBe('Chave aleatória');
  });
});

describe('newPasswordSchema', () => {
  it('aceita senha com letras e números confirmada', () => {
    expect(
      newPasswordSchema.safeParse({ password: 'senha1234', confirmPassword: 'senha1234' }).success,
    ).toBe(true);
  });

  it.each([
    ['curta', 'abc123', 'abc123', ['password'], 'A senha deve ter no mínimo 8 caracteres'],
    ['sem número', 'abcdefgh', 'abcdefgh', ['password'], 'Use ao menos um número'],
    ['sem letra', '12345678', '12345678', ['password'], 'Use ao menos uma letra'],
    [
      'longa demais',
      `a1${'x'.repeat(127)}`,
      `a1${'x'.repeat(127)}`,
      ['password'],
      'Senha muito longa',
    ],
    ['confirmação vazia', 'senha1234', '', ['confirmPassword'], 'Confirme a senha'],
    [
      'confirmação divergente',
      'senha1234',
      'senha9999',
      ['confirmPassword'],
      'As senhas não conferem',
    ],
  ])('rejeita senha %s', (_, password, confirmPassword, path, message) => {
    const result = newPasswordSchema.safeParse({ password, confirmPassword });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({ path, message });
  });
});

describe('userAccountSchema — campos de vínculo de saldo', () => {
  it('aceita os IDs do último crédito e do último débito', () => {
    const account = {
      ...userAccountFixture,
      lastCreditTransactionId: 'consignado-loan-1',
      lastDebitTransactionId: 'pix-abc',
    };
    expect(userAccountSchema.parse(account)).toEqual(account);
  });

  it('rejeita ID vazio', () => {
    expect(
      userAccountSchema.safeParse({ ...userAccountFixture, lastDebitTransactionId: '' }).success,
    ).toBe(false);
  });
});
