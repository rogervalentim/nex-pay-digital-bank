import { describe, expect, it } from '@jest/globals';

import { DomainError, toUserMessage } from '@/lib/errors';
import {
  formatDateTime,
  formatDayLabel,
  formatPercent,
  formatTime,
  toLocalDateKey,
} from '@/lib/format';
import { maskCepInput, maskCpfInput, maskPhoneInput } from '@/lib/masks';
import { receiptText } from '@/lib/receipt';
import { buildStatementSections } from '@/lib/statement';
import { transaction } from '@/test/fixtures';

describe('máscaras de digitação', () => {
  it.each([
    ['', ''],
    ['529', '529'],
    ['5299', '529.9'],
    ['52998224725', '529.982.247-25'],
    ['529.982.247-2599', '529.982.247-25'],
  ])('CPF %p → %p', (input, expected) => {
    expect(maskCpfInput(input)).toBe(expected);
  });

  it.each([
    ['01310', '01310'],
    ['013101', '01310-1'],
    ['01310-100999', '01310-100'],
  ])('CEP %p → %p', (input, expected) => {
    expect(maskCepInput(input)).toBe(expected);
  });

  it.each([
    ['11', '(11'],
    ['1133334444', '(11) 3333-4444'],
    ['11987654321', '(11) 98765-4321'],
    ['(11) 98765-432199', '(11) 98765-4321'],
  ])('telefone %p → %p', (input, expected) => {
    expect(maskPhoneInput(input)).toBe(expected);
  });
});

describe('formatação de datas no fuso de Brasília', () => {
  // 02:30 UTC de 29/11 ainda é 28/11 em Brasília (UTC-3).
  const iso = '2026-11-29T02:30:00.000Z';

  it('formata data, hora e chave do dia', () => {
    expect(formatDateTime(iso)).toBe('28/11/2026, 23:30');
    expect(formatTime(iso)).toBe('23:30');
    expect(toLocalDateKey(iso)).toBe('2026-11-28');
  });

  it('gera o rótulo do dia com inicial maiúscula', () => {
    expect(formatDayLabel(iso)).toBe('Sábado, 28 de novembro');
  });

  it('formata percentuais com vírgula', () => {
    expect(formatPercent(0.1723)).toBe('17,23%');
    expect(formatPercent(0.018, 1)).toBe('1,8%');
  });
});

describe('toUserMessage', () => {
  it('preserva a mensagem de DomainError', () => {
    expect(toUserMessage(new DomainError('Saldo insuficiente.'))).toBe('Saldo insuficiente.');
  });

  it.each([
    ['auth/invalid-credential', 'E-mail ou senha incorretos.'],
    ['auth/email-already-in-use', 'Já existe uma conta com este e-mail.'],
    ['permission-denied', 'Operação não permitida para sua conta.'],
    ['firestore/permission-denied', 'Operação não permitida para sua conta.'],
    ['storage/unauthorized', 'Envio não permitido. Verifique o arquivo e tente novamente.'],
  ])('traduz o código %s', (code, message) => {
    expect(toUserMessage({ code })).toBe(message);
  });

  it.each([new Error('boom'), { code: 'auth/desconhecido' }, { code: 42 }, null, 'texto'])(
    'usa mensagem genérica para %p',
    (error) => {
      expect(toUserMessage(error)).toBe('Erro inesperado. Tente novamente.');
    },
  );
});

describe('buildStatementSections', () => {
  const transactions = [
    transaction({ id: 'a', createdAt: '2026-11-28T18:00:00.000Z' }),
    transaction({ id: 'b', type: 'KYC_BONUS', createdAt: '2026-11-28T13:00:00.000Z' }),
    // 01:00 UTC de 28/11 = 22:00 de 27/11 em Brasília.
    transaction({ id: 'c', createdAt: '2026-11-28T01:00:00.000Z' }),
  ];

  it('agrupa por dia local mantendo a ordem', () => {
    const sections = buildStatementSections(transactions, 'ALL');
    expect(sections.map((s) => [s.key, s.data.map((t) => t.id)])).toEqual([
      ['2026-11-28', ['a', 'b']],
      ['2026-11-27', ['c']],
    ]);
    expect(sections[0]?.title).toBe('Sábado, 28 de novembro');
  });

  it('filtra por tipo de lançamento', () => {
    expect(buildStatementSections(transactions, 'KYC_BONUS')).toEqual([
      expect.objectContaining({ key: '2026-11-28', data: [transactions[1]] }),
    ]);
    expect(buildStatementSections(transactions, 'PIX_IN')).toEqual([]);
  });
});

describe('receiptText', () => {
  it('monta o comprovante com CPF parcialmente oculto', () => {
    const text = receiptText(
      transaction({
        pixKey: '52998224725',
        description: 'Aluguel',
        createdAt: '2026-11-28T15:30:00.000Z',
      }),
      'Maria da Silva',
    );
    expect(text.split('\n')).toEqual([
      'Comprovante de Pix — NexPay',
      'Valor: R$ 25,00',
      'Data: 28/11/2026, 12:30',
      'De: Maria da Silva',
      'Para (CPF): ***.982.247-**',
      'Mensagem: Aluguel',
      'ID da transação: tx-1',
    ]);
  });

  it('omite chave e mensagem ausentes', () => {
    const text = receiptText(transaction({ pixKey: undefined, description: '' }), 'Maria');
    expect(text).not.toContain('Para');
    expect(text).not.toContain('Mensagem');
  });
});
