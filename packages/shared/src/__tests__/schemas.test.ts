import { describe, expect, it } from '@jest/globals';
import type { z } from 'zod';

import {
  cepInputSchema,
  centsSchema,
  consignadoRequestSchema,
  cpfInputSchema,
  createConsignadoProposalSchema,
  createPixTransferSchema,
  creditDecisionSchema,
  emailSchema,
  isoDateTimeSchema,
  kycDecisionSchema,
  onboardingAddressSchema,
  onboardingPersonalDataSchema,
  onboardingSchema,
  phoneInputSchema,
  pixKeySchema,
  pixTransferFormSchema,
  positiveCentsSchema,
  storedCpfSchema,
  transactionSchema,
  userAccountSchema,
} from '../schemas';
import { consignadoRequestFixture, transactionFixture, userAccountFixture } from './fixtures';

/** Primeira mensagem de erro de um safeParse que falhou. */
function firstIssue(result: z.ZodSafeParseResult<unknown>) {
  if (result.success) throw new Error('esperava falha de validação');
  const [issue] = result.error.issues;
  return { message: issue?.message, path: issue?.path };
}

describe('esquemas primitivos', () => {
  it('centsSchema aceita apenas inteiros não negativos', () => {
    expect(centsSchema.safeParse(0).success).toBe(true);
    expect(centsSchema.safeParse(150_000).success).toBe(true);
    expect(firstIssue(centsSchema.safeParse(1.5)).message).toBe(
      'Valor deve estar em centavos (inteiro)',
    );
    expect(firstIssue(centsSchema.safeParse(-1)).message).toBe('Valor não pode ser negativo');
    expect(firstIssue(centsSchema.safeParse('100')).message).toBe('Valor deve ser numérico');
  });

  it('positiveCentsSchema rejeita zero', () => {
    expect(firstIssue(positiveCentsSchema.safeParse(0)).message).toBe(
      'Informe um valor maior que zero',
    );
    expect(positiveCentsSchema.safeParse(1).success).toBe(true);
  });

  it('cpfInputSchema normaliza e valida', () => {
    expect(cpfInputSchema.parse(' 529.982.247-25 ')).toBe('52998224725');
    expect(firstIssue(cpfInputSchema.safeParse('529.982.247-24')).message).toBe('CPF inválido');
    expect(firstIssue(cpfInputSchema.safeParse('')).message).toBe('Informe o CPF');
  });

  it('storedCpfSchema exige 11 dígitos sem máscara', () => {
    expect(storedCpfSchema.safeParse('52998224725').success).toBe(true);
    expect(storedCpfSchema.safeParse('529.982.247-25').success).toBe(false);
  });

  it('cepInputSchema normaliza para 8 dígitos', () => {
    expect(cepInputSchema.parse('01310-100')).toBe('01310100');
    expect(firstIssue(cepInputSchema.safeParse('0131')).message).toBe('CEP inválido');
  });

  it('phoneInputSchema normaliza para dígitos', () => {
    expect(phoneInputSchema.parse('(11) 98765-4321')).toBe('11987654321');
    expect(firstIssue(phoneInputSchema.safeParse('(11) 8765-432')).message).toBe(
      'Telefone inválido',
    );
  });

  it('emailSchema normaliza e valida', () => {
    expect(emailSchema.parse('  Maria@Example.COM ')).toBe('maria@example.com');
    expect(firstIssue(emailSchema.safeParse('maria@')).message).toBe('E-mail inválido');
  });

  it('isoDateTimeSchema aceita ISO 8601 com Z ou offset', () => {
    expect(isoDateTimeSchema.safeParse('2026-11-28T15:30:00.000Z').success).toBe(true);
    expect(isoDateTimeSchema.safeParse('2026-11-28T12:30:00-03:00').success).toBe(true);
    expect(isoDateTimeSchema.safeParse('28/11/2026').success).toBe(false);
  });
});

describe('userAccountSchema', () => {
  it('aceita documento válido', () => {
    expect(userAccountSchema.parse(userAccountFixture)).toEqual(userAccountFixture);
  });

  it('aceita campos opcionais de KYC', () => {
    const approved = {
      ...userAccountFixture,
      accountStatus: 'REJECTED',
      kycDocumentUrl: 'https://storage.example.com/kyc/user-123.jpg',
      rejectionReason: 'Documento ilegível',
    };
    expect(userAccountSchema.safeParse(approved).success).toBe(true);
  });

  it.each([
    ['saldo fracionado', { balance: 10.5 }, ['balance']],
    ['saldo negativo', { balance: -1 }, ['balance']],
    ['CPF inválido', { cpf: '11111111111' }, ['cpf']],
    ['status desconhecido', { accountStatus: 'BLOCKED' }, ['accountStatus']],
    ['URL de documento inválida', { kycDocumentUrl: 'nao-e-url' }, ['kycDocumentUrl']],
    ['data inválida', { createdAt: 'ontem' }, ['createdAt']],
    ['nome sem sobrenome', { fullName: 'Maria' }, ['fullName']],
  ])('rejeita %s', (_, override, path) => {
    expect(
      firstIssue(userAccountSchema.safeParse({ ...userAccountFixture, ...override })).path,
    ).toEqual(path);
  });

  it('rejeita UF inválida com mensagem própria', () => {
    const result = userAccountSchema.safeParse({
      ...userAccountFixture,
      address: { ...userAccountFixture.address, state: 'XX' },
    });
    expect(firstIssue(result)).toEqual({ message: 'UF inválida', path: ['address', 'state'] });
  });
});

describe('onboarding', () => {
  const personal = {
    fullName: '  Maria da Silva ',
    cpf: '529.982.247-25',
    email: 'Maria@Example.com',
    phone: '(11) 98765-4321',
    monthlyIncome: 300_000,
  };
  const address = {
    cep: '01310-100',
    street: 'Avenida Paulista',
    number: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  };

  it('normaliza os dados pessoais', () => {
    expect(onboardingPersonalDataSchema.parse(personal)).toEqual({
      fullName: 'Maria da Silva',
      cpf: '52998224725',
      email: 'maria@example.com',
      phone: '11987654321',
      monthlyIncome: 300_000,
    });
  });

  it('exige renda positiva', () => {
    const result = onboardingPersonalDataSchema.safeParse({ ...personal, monthlyIncome: 0 });
    expect(firstIssue(result).path).toEqual(['monthlyIncome']);
  });

  it('valida o endereço com mensagens de campo', () => {
    expect(onboardingAddressSchema.parse(address).cep).toBe('01310100');
    expect(firstIssue(onboardingAddressSchema.safeParse({ ...address, number: ' ' }))).toEqual({
      message: 'Informe o número',
      path: ['number'],
    });
  });

  it('valida o cadastro completo', () => {
    const data = onboardingSchema.parse({ ...personal, address });
    expect(data.address.cep).toBe('01310100');
    expect(data.cpf).toBe('52998224725');
  });
});

describe('kycDecisionSchema', () => {
  it('aprovação não exige motivo', () => {
    expect(kycDecisionSchema.safeParse({ decision: 'APPROVED' }).success).toBe(true);
  });

  it('reprovação exige motivo com no mínimo 10 caracteres', () => {
    expect(kycDecisionSchema.safeParse({ decision: 'REJECTED' }).success).toBe(false);
    expect(
      firstIssue(kycDecisionSchema.safeParse({ decision: 'REJECTED', rejectionReason: 'ruim' }))
        .path,
    ).toEqual(['rejectionReason']);
    expect(
      kycDecisionSchema.safeParse({
        decision: 'REJECTED',
        rejectionReason: 'Documento ilegível e foto cortada',
      }).success,
    ).toBe(true);
  });
});

describe('transactionSchema', () => {
  it('aceita lançamento válido', () => {
    expect(transactionSchema.parse(transactionFixture)).toEqual(transactionFixture);
  });

  it.each([
    ['valor zero', { amount: 0 }, ['amount']],
    ['tipo desconhecido', { type: 'TED' }, ['type']],
    ['descrição longa demais', { description: 'x'.repeat(141) }, ['description']],
  ])('rejeita %s', (_, override, path) => {
    expect(
      firstIssue(transactionSchema.safeParse({ ...transactionFixture, ...override })).path,
    ).toEqual(path);
  });
});

describe('Pix', () => {
  it('pixKeySchema transforma a chave em { type, value }', () => {
    expect(pixKeySchema.parse('529.982.247-25')).toEqual({ type: 'CPF', value: '52998224725' });
    expect(firstIssue(pixKeySchema.safeParse('invalida')).message).toBe('Chave Pix inválida');
    expect(firstIssue(pixKeySchema.safeParse('')).message).toBe('Informe a chave Pix');
  });

  it('pixTransferFormSchema limita a descrição', () => {
    const result = pixTransferFormSchema.safeParse({
      pixKey: 'a@example.com',
      amount: 100,
      description: 'x'.repeat(141),
    });
    expect(firstIssue(result).message).toBe('Máximo de 140 caracteres');
  });

  it('createPixTransferSchema aplica a regra de saldo no campo amount', () => {
    const schema = createPixTransferSchema({ balance: 1_000 });
    expect(schema.safeParse({ pixKey: 'a@example.com', amount: 1_000 }).success).toBe(true);
    expect(firstIssue(schema.safeParse({ pixKey: 'a@example.com', amount: 1_001 }))).toEqual({
      message: 'Saldo insuficiente para esta transferência.',
      path: ['amount'],
    });
  });

  it('createPixTransferSchema com chave inválida reporta só a chave, sem quebrar', () => {
    const schema = createPixTransferSchema({ balance: 1_000 });
    const result = schema.safeParse({ pixKey: 'chave-invalida', amount: 5_000 });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => [i.path, i.message])).toEqual([
      [['pixKey'], 'Chave Pix inválida'],
    ]);
  });

  it('createPixTransferSchema aponta autotransferência no campo pixKey', () => {
    const schema = createPixTransferSchema({ balance: 1_000, ownPixKeys: ['52998224725'] });
    expect(firstIssue(schema.safeParse({ pixKey: '529.982.247-25', amount: 100 })).path).toEqual([
      'pixKey',
    ]);
  });

  it('createPixTransferSchema bloqueia conta não aprovada', () => {
    const schema = createPixTransferSchema({ balance: 1_000, accountStatus: 'PENDING_KYC' });
    expect(firstIssue(schema.safeParse({ pixKey: 'a@example.com', amount: 100 })).message).toBe(
      'Sua conta ainda não está liberada para transferências.',
    );
  });
});

describe('consignado', () => {
  it('consignadoRequestSchema aceita documento válido', () => {
    expect(consignadoRequestSchema.parse(consignadoRequestFixture)).toEqual(
      consignadoRequestFixture,
    );
  });

  it.each([
    ['prazo não permitido', { installments: 30 }, ['installments']],
    ['taxa inválida', { interestRateMonthly: 1.5 }, ['interestRateMonthly']],
    ['status desconhecido', { status: 'PAID' }, ['status']],
    ['CPF inválido', { userCpf: '12345678900' }, ['userCpf']],
  ])('consignadoRequestSchema rejeita %s', (_, override, path) => {
    const result = consignadoRequestSchema.safeParse({ ...consignadoRequestFixture, ...override });
    expect(firstIssue(result).path).toEqual(path);
  });

  it('mensagem de prazo lista as opções permitidas', () => {
    const result = consignadoRequestSchema.safeParse({
      ...consignadoRequestFixture,
      installments: 30,
    });
    expect(firstIssue(result).message).toBe('Prazo inválido. Opções: 12, 24, 36, 48, 60, 72 meses');
  });

  describe('createConsignadoProposalSchema', () => {
    const schema = createConsignadoProposalSchema({
      monthlyIncome: 300_000,
      interestRateMonthly: 0.018,
    });

    it('aceita proposta dentro da margem', () => {
      expect(schema.safeParse({ requestedAmount: 1_000_000, installments: 24 }).success).toBe(true);
    });

    it('aponta margem excedida no campo requestedAmount', () => {
      const issue = firstIssue(schema.safeParse({ requestedAmount: 5_000_000, installments: 24 }));
      expect(issue.path).toEqual(['requestedAmount']);
      expect(issue.message).toContain('excede a margem');
    });

    it('aponta prazo inválido no campo installments', () => {
      expect(
        firstIssue(schema.safeParse({ requestedAmount: 1_000_000, installments: 30 })).path,
      ).toEqual(['installments']);
    });

    it('considera margem já comprometida', () => {
      const committed = createConsignadoProposalSchema({
        monthlyIncome: 300_000,
        interestRateMonthly: 0.018,
        committedInstallments: 105_000,
      });
      expect(
        firstIssue(committed.safeParse({ requestedAmount: 100_000, installments: 12 })).message,
      ).toBe('Não há margem consignável disponível.');
    });
  });

  it('creditDecisionSchema exige justificativa na reprovação', () => {
    expect(creditDecisionSchema.safeParse({ decision: 'APPROVED' }).success).toBe(true);
    expect(
      creditDecisionSchema.safeParse({ decision: 'APPROVED', reviewNotes: 'Ok, margem livre' })
        .success,
    ).toBe(true);
    expect(firstIssue(creditDecisionSchema.safeParse({ decision: 'REJECTED' })).path).toEqual([
      'reviewNotes',
    ]);
    expect(
      creditDecisionSchema.safeParse({
        decision: 'REJECTED',
        reviewNotes: 'Margem comprometida com outro banco',
      }).success,
    ).toBe(true);
  });
});
