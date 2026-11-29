import { describe, expect, it } from '@jest/globals';

import {
  isValidPixKey,
  isValidPixKeyOfType,
  parsePixKey,
  PIX_TRANSFER_ERROR_MESSAGES,
  validatePixTransfer,
  type PixTransferInput,
} from '../domain/pix';

const EVP = '123e4567-e89b-42d3-a456-426614174000';

describe('parsePixKey', () => {
  it.each([
    ['e-mail (normalizado em minúsculas)', ' Fulano@Email.COM ', 'EMAIL', 'fulano@email.com'],
    ['EVP (UUID v4)', EVP.toUpperCase(), 'EVP', EVP],
    ['telefone com +55', '+55 (11) 98765-4321', 'PHONE', '+5511987654321'],
    ['telefone fixo com +55', '+55 21 2555-1234', 'PHONE', '+552125551234'],
    ['CPF com máscara', '529.982.247-25', 'CPF', '52998224725'],
    ['CPF sem máscara', '52998224725', 'CPF', '52998224725'],
    ['CNPJ numérico', '11.222.333/0001-81', 'CNPJ', '11222333000181'],
    ['CNPJ alfanumérico', '12.abc.345/01de-35', 'CNPJ', '12ABC34501DE35'],
  ])('identifica %s', (_, input, type, value) => {
    expect(parsePixKey(input)).toEqual({ type, value });
  });

  it.each([
    ['vazia', ''],
    ['só espaços', '   '],
    ['e-mail sem domínio', 'fulano@'],
    ['e-mail sem TLD', 'fulano@email'],
    ['e-mail longo demais (> 77)', `${'a'.repeat(70)}@email.com`],
    ['telefone sem +55 (colide com CPF)', '11987654321'],
    ['telefone de outro país', '+1 202 555 0100'],
    ['CPF com DV errado', '529.982.247-24'],
    ['CNPJ com DV errado', '11.222.333/0001-82'],
    ['UUID que não é v4', '123e4567-e89b-12d3-a456-426614174000'],
    ['texto aleatório', 'minha-chave'],
  ])('rejeita chave inválida (%s)', (_, input) => {
    expect(parsePixKey(input)).toBeNull();
    expect(isValidPixKey(input)).toBe(false);
  });

  it('isValidPixKeyOfType confere o tipo esperado', () => {
    expect(isValidPixKeyOfType('52998224725', 'CPF')).toBe(true);
    expect(isValidPixKeyOfType('52998224725', 'PHONE')).toBe(false);
    expect(isValidPixKeyOfType('invalida', 'EMAIL')).toBe(false);
  });
});

describe('validatePixTransfer', () => {
  const base: PixTransferInput = {
    balance: 10_000,
    amount: 2_500,
    pixKey: 'destino@email.com',
  };

  it('aprova transferência válida e calcula o saldo final', () => {
    const result = validatePixTransfer(base);
    expect(result).toEqual({
      ok: true,
      value: {
        pixKey: { type: 'EMAIL', value: 'destino@email.com' },
        amount: 2_500,
        balanceAfter: 7_500,
      },
    });
  });

  it('permite transferir exatamente o saldo disponível', () => {
    const result = validatePixTransfer({ ...base, amount: 10_000 });
    expect(result.ok && result.value.balanceAfter).toBe(0);
  });

  it('aceita conta APPROVED quando o status é informado', () => {
    expect(validatePixTransfer({ ...base, accountStatus: 'APPROVED' }).ok).toBe(true);
  });

  it.each([
    ['saldo insuficiente', { amount: 10_001 }, 'INSUFFICIENT_BALANCE'],
    ['saldo não inteiro', { balance: 100.5 }, 'INSUFFICIENT_BALANCE'],
    ['valor zero', { amount: 0 }, 'INVALID_AMOUNT'],
    ['valor negativo', { amount: -100 }, 'INVALID_AMOUNT'],
    ['valor fracionado', { amount: 10.5 }, 'INVALID_AMOUNT'],
    ['valor NaN', { amount: Number.NaN }, 'INVALID_AMOUNT'],
    ['chave inválida', { pixKey: 'nao-e-chave' }, 'INVALID_PIX_KEY'],
    ['conta pendente de KYC', { accountStatus: 'PENDING_KYC' }, 'ACCOUNT_NOT_APPROVED'],
    ['conta reprovada', { accountStatus: 'REJECTED' }, 'ACCOUNT_NOT_APPROVED'],
    ['acima do limite', { maxAmountPerTransaction: 1_000 }, 'AMOUNT_ABOVE_LIMIT'],
    [
      'autotransferência (mesma chave com outra máscara)',
      { pixKey: '52998224725', ownPixKeys: ['529.982.247-25'] },
      'SELF_TRANSFER',
    ],
  ] as const)('rejeita: %s', (_, override, error) => {
    const result = validatePixTransfer({ ...base, ...override });
    expect(result).toEqual({ ok: false, error, message: PIX_TRANSFER_ERROR_MESSAGES[error] });
  });

  it('permite valor exatamente igual ao limite por transação', () => {
    expect(validatePixTransfer({ ...base, maxAmountPerTransaction: 2_500 }).ok).toBe(true);
  });

  it('ignora chaves próprias inválidas na checagem de autotransferência', () => {
    expect(validatePixTransfer({ ...base, ownPixKeys: ['lixo', ''] }).ok).toBe(true);
  });

  it('prioriza status da conta, depois chave, depois valor e por fim saldo', () => {
    const allWrong = {
      balance: 0,
      amount: 0,
      pixKey: 'x',
      accountStatus: 'PENDING_KYC',
    } as const;
    expect(validatePixTransfer(allWrong)).toMatchObject({ error: 'ACCOUNT_NOT_APPROVED' });
    expect(validatePixTransfer({ ...allWrong, accountStatus: 'APPROVED' })).toMatchObject({
      error: 'INVALID_PIX_KEY',
    });
    expect(
      validatePixTransfer({ ...allWrong, accountStatus: 'APPROVED', pixKey: EVP }),
    ).toMatchObject({ error: 'INVALID_AMOUNT' });
  });

  it('possui mensagem pt-BR para todo código de erro', () => {
    for (const message of Object.values(PIX_TRANSFER_ERROR_MESSAGES)) {
      expect(message.length).toBeGreaterThan(0);
    }
  });
});
