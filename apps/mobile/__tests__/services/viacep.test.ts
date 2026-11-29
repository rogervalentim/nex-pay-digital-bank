import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { DomainError } from '@/lib/errors';
import { lookupCep } from '@/services/viacep';

type FetchMock = jest.Mock<typeof fetch>;

function respond(status: number, body: unknown): FetchMock {
  return jest.fn<typeof fetch>(() =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    } as Response),
  );
}

const PAULISTA = {
  cep: '01310-100',
  logradouro: 'Avenida Paulista ',
  bairro: 'Bela Vista',
  localidade: 'São Paulo',
  uf: 'SP',
};

afterEach(() => {
  jest.useRealTimers();
});

describe('lookupCep', () => {
  it('consulta a API pública com o CEP normalizado e mapeia o endereço', async () => {
    const fetchMock = respond(200, PAULISTA);
    await expect(lookupCep('01310-100', fetchMock)).resolves.toEqual({
      cep: '01310100',
      street: 'Avenida Paulista',
      neighborhood: 'Bela Vista',
      city: 'São Paulo',
      state: 'SP',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://viacep.com.br/ws/01310100/json/',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
  });

  it('aceita CEP de cidade sem logradouro', async () => {
    const result = await lookupCep(
      '78850000',
      respond(200, {
        ...PAULISTA,
        logradouro: '',
        bairro: '',
        localidade: 'Primavera do Leste',
        uf: 'MT',
      }),
    );
    expect(result).toMatchObject({ street: '', city: 'Primavera do Leste', state: 'MT' });
  });

  it.each([
    ['erro: true', respond(200, { erro: true })],
    ['erro: "true"', respond(200, { erro: 'true' })],
    ['HTTP 400', respond(400, {})],
  ])('retorna null para CEP inexistente (%s)', async (_, fetchMock) => {
    await expect(lookupCep('99999999', fetchMock)).resolves.toBeNull();
  });

  it('rejeita CEP incompleto sem chamar a rede', async () => {
    const fetchMock = respond(200, PAULISTA);
    await expect(lookupCep('0131', fetchMock)).rejects.toThrow('Informe um CEP com 8 dígitos.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['erro do servidor', respond(500, {}), 'Não foi possível consultar o CEP agora.'],
    [
      'resposta fora do contrato',
      respond(200, { uf: 'XX' }),
      'Resposta inesperada do serviço de CEP.',
    ],
    [
      'falha de rede',
      jest.fn<typeof fetch>(() => Promise.reject(new TypeError('Network request failed'))),
      'Não foi possível consultar o CEP. Verifique sua conexão.',
    ],
  ])('traduz %s em DomainError', async (_, fetchMock, message) => {
    const error = await lookupCep('01310100', fetchMock).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).message).toBe(message);
  });

  it('aborta a requisição após o tempo limite', async () => {
    jest.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetchMock = jest.fn<typeof fetch>((_url, init) => {
      signal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });
    const pending = lookupCep('01310100', fetchMock);
    jest.advanceTimersByTime(8_000);
    await expect(pending).rejects.toThrow('Verifique sua conexão');
    expect(signal?.aborted).toBe(true);
  });
});
