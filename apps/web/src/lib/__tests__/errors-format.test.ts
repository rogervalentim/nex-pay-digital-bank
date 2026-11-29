import { describe, expect, it } from '@jest/globals';
import { FirebaseError } from 'firebase/app';

import { DomainError, toUserMessage } from '@/lib/errors';
import { formatDate, formatDateTime, formatPercent, toLocalDateKey } from '@/lib/format';
import { cn } from '@/lib/utils';

describe('toUserMessage', () => {
  it('devolve a mensagem de erros de domínio', () => {
    expect(toUserMessage(new DomainError('Conta não encontrada.'))).toBe('Conta não encontrada.');
  });

  it.each([
    ['auth/invalid-credential', 'E-mail ou senha incorretos.'],
    ['auth/too-many-requests', 'Muitas tentativas. Aguarde alguns minutos e tente novamente.'],
    ['auth/network-request-failed', 'Falha de conexão. Verifique sua internet.'],
    ['auth/admin-restricted-operation', 'O acesso demo está desabilitado no Firebase.'],
    ['permission-denied', 'Você não tem permissão para esta operação.'],
    ['aborted', 'Conflito com outra operação simultânea. Tente novamente.'],
  ])('traduz o código Firebase %s', (code, message) => {
    expect(toUserMessage(new FirebaseError(code, 'original'))).toBe(message);
  });

  it('expõe o código de erros Firebase desconhecidos', () => {
    expect(toUserMessage(new FirebaseError('storage/quota-exceeded', 'x'))).toBe(
      'Erro inesperado (storage/quota-exceeded).',
    );
  });

  it('usa mensagem genérica para qualquer outro erro', () => {
    expect(toUserMessage(new Error('boom'))).toBe('Erro inesperado. Tente novamente.');
    expect(toUserMessage('string')).toBe('Erro inesperado. Tente novamente.');
  });
});

describe('formatadores de data e percentual', () => {
  it('formata no fuso de São Paulo', () => {
    expect(formatDateTime('2026-11-28T15:30:00.000Z')).toMatch(/28\/11\/2026.*12:30/);
    expect(formatDate('2026-11-28T15:30:00.000Z')).toBe('28/11/2026');
  });

  it('calcula a data local considerando a virada do dia em UTC', () => {
    // 02:00 UTC do dia 29 ainda é dia 28 em São Paulo (UTC-3).
    expect(toLocalDateKey('2026-11-29T02:00:00.000Z')).toBe('2026-11-28');
    expect(toLocalDateKey('2026-11-29T03:00:00.000Z')).toBe('2026-11-29');
  });

  it('formata percentuais e trata infinito', () => {
    expect(formatPercent(0.018)).toMatch(/^1,8\s?%$/);
    expect(formatPercent(0.35)).toMatch(/^35,0\s?%$/);
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('cn', () => {
  it('mescla classes e resolve conflitos do Tailwind', () => {
    expect(cn('px-2 py-1', false, 'px-4')).toBe('py-1 px-4');
  });
});
