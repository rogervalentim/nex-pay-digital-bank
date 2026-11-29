import { describe, expect, it } from '@jest/globals';

import {
  formatCEP,
  formatCNPJ,
  formatCPF,
  isValidBrazilianPhone,
  isValidCEP,
  isValidCNPJ,
  isValidCPF,
  maskCPF,
  onlyDigits,
  sanitizeCEP,
  sanitizeCNPJ,
  sanitizeCPF,
} from '../domain/documents';

describe('onlyDigits', () => {
  it('remove tudo que não for dígito', () => {
    expect(onlyDigits('(11) 9.8765-4321 abc')).toBe('11987654321');
    expect(onlyDigits('')).toBe('');
  });
});

describe('CPF', () => {
  it.each(['529.982.247-25', '52998224725', '111.444.777-35', ' 529.982.247-25 '])(
    'aceita CPF válido %p',
    (cpf) => {
      expect(isValidCPF(cpf)).toBe(true);
    },
  );

  it.each([
    ['primeiro dígito verificador errado', '529.982.247-35'],
    ['segundo dígito verificador errado', '529.982.247-24'],
    ['sequência repetida', '111.111.111-11'],
    ['sequência de zeros', '00000000000'],
    ['curto demais', '5299822472'],
    ['longo demais', '529982247251'],
    ['vazio', ''],
    ['letras', 'abc.def.ghi-jk'],
  ])('rejeita CPF inválido (%s)', (_, cpf) => {
    expect(isValidCPF(cpf)).toBe(false);
  });

  it('aceita CPFs cujo dígito verificador é zero (resto 10)', () => {
    // 123.456.789-09: primeiro DV calculado com resto 10 → 0.
    expect(isValidCPF('123.456.789-09')).toBe(true);
  });

  it('sanitiza, formata e mascara', () => {
    expect(sanitizeCPF('529.982.247-25')).toBe('52998224725');
    expect(formatCPF('52998224725')).toBe('529.982.247-25');
    expect(maskCPF('529.982.247-25')).toBe('***.982.247-**');
  });

  it('devolve a entrada sanitizada quando incompleta', () => {
    expect(formatCPF('529.98')).toBe('52998');
    expect(maskCPF('529')).toBe('529');
  });
});

describe('CNPJ', () => {
  it.each(['11.222.333/0001-81', '11222333000181', '12.ABC.345/01DE-35', '12abc34501de35'])(
    'aceita CNPJ válido (numérico ou alfanumérico) %p',
    (cnpj) => {
      expect(isValidCNPJ(cnpj)).toBe(true);
    },
  );

  it.each([
    ['DV errado', '11.222.333/0001-82'],
    ['DV alfanumérico errado', '12.ABC.345/01DE-36'],
    ['sequência repetida', '00.000.000/0000-00'],
    ['letra na posição do DV', '12ABC34501DE3A'],
    ['curto demais', '1122233300018'],
    ['vazio', ''],
  ])('rejeita CNPJ inválido (%s)', (_, cnpj) => {
    expect(isValidCNPJ(cnpj)).toBe(false);
  });

  it('sanitiza e formata', () => {
    expect(sanitizeCNPJ('12.abc.345/01de-35')).toBe('12ABC34501DE35');
    expect(formatCNPJ('11222333000181')).toBe('11.222.333/0001-81');
    expect(formatCNPJ('12ABC34501DE35')).toBe('12.ABC.345/01DE-35');
    expect(formatCNPJ('1122')).toBe('1122');
  });
});

describe('CEP', () => {
  it('valida, sanitiza e formata', () => {
    expect(isValidCEP('01310-100')).toBe(true);
    expect(isValidCEP('01310100')).toBe(true);
    expect(isValidCEP('0131010')).toBe(false);
    expect(isValidCEP('')).toBe(false);
    expect(sanitizeCEP('01310-100')).toBe('01310100');
    expect(formatCEP('01310100')).toBe('01310-100');
    expect(formatCEP('0131')).toBe('0131');
  });
});

describe('isValidBrazilianPhone', () => {
  it.each(['11987654321', '(11) 98765-4321', '1133334444', '(21) 2555-1234'])(
    'aceita telefone válido %p',
    (phone) => {
      expect(isValidBrazilianPhone(phone)).toBe(true);
    },
  );

  it.each([
    ['celular sem o 9', '11887654321'],
    ['DDD começando com 0', '01987654321'],
    ['fixo iniciando com 9 e 10 dígitos', '1193334444'],
    ['curto demais', '119876543'],
    ['vazio', ''],
  ])('rejeita telefone inválido (%s)', (_, phone) => {
    expect(isValidBrazilianPhone(phone)).toBe(false);
  });
});
