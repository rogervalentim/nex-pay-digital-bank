import { describe, expect, it } from '@jest/globals';

import {
  FIREBASE_STORAGE_EMULATOR_ORIGINS,
  FIREBASE_STORAGE_ORIGIN,
  parseKycDocumentUrl,
} from '../domain/kyc-document';

const BUCKET = 'nexpay.firebasestorage.app';
const OPTIONS = { bucket: BUCKET, uid: 'user-123' };

function url(objectPath: string, { origin = FIREBASE_STORAGE_ORIGIN, query = '?alt=media' } = {}) {
  return `${origin}/v0/b/${BUCKET}/o/${objectPath}${query}`;
}

describe('parseKycDocumentUrl', () => {
  it('aceita a URL de download do documento do próprio titular', () => {
    expect(
      parseKycDocumentUrl(
        url('kyc%2Fuser-123%2Frg-frente.jpg', { query: '?alt=media&token=a1-b2' }),
        OPTIONS,
      ),
    ).toEqual({
      objectPath: 'kyc/user-123/rg-frente.jpg',
      fileName: 'rg-frente.jpg',
      isPdf: false,
    });
  });

  it('identifica PDF pela extensão, sem diferenciar maiúsculas', () => {
    expect(parseKycDocumentUrl(url('kyc%2Fuser-123%2FCNH.PDF'), OPTIONS)?.isPdf).toBe(true);
  });

  it('aceita o emulador apenas quando a origem é permitida', () => {
    const emulatorUrl = url('kyc%2Fuser-123%2Fa.png', { origin: 'http://127.0.0.1:9199' });
    expect(parseKycDocumentUrl(emulatorUrl, OPTIONS)).toBeNull();
    expect(
      parseKycDocumentUrl(emulatorUrl, {
        ...OPTIONS,
        allowedOrigins: [FIREBASE_STORAGE_ORIGIN, ...FIREBASE_STORAGE_EMULATOR_ORIGINS],
      }),
    ).not.toBeNull();
  });

  it.each([
    ['texto que não é URL', 'documento.jpg'],
    ['esquema javascript', 'javascript:alert(1)//kyc%2Fuser-123%2Fa.pdf'],
    [
      'domínio externo',
      `https://evil.example.com/v0/b/${BUCKET}/o/kyc%2Fuser-123%2Fa.jpg?alt=media`,
    ],
    [
      'subdomínio enganoso',
      `https://firebasestorage.googleapis.com.evil.com/v0/b/${BUCKET}/o/kyc%2Fuser-123%2Fa.jpg?alt=media`,
    ],
    [
      'HTTP sem TLS',
      url('kyc%2Fuser-123%2Fa.jpg', { origin: 'http://firebasestorage.googleapis.com' }),
    ],
    ['credenciais na URL', url('kyc%2Fuser-123%2Fa.jpg').replace('https://', 'https://x:y@')],
    ['fragmento', `${url('kyc%2Fuser-123%2Fa.jpg')}#x`],
    ['outro bucket', url('kyc%2Fuser-123%2Fa.jpg').replace(BUCKET, 'evil.appspot.com')],
    ['pasta de outro cliente', url('kyc%2Fuser-999%2Fa.jpg')],
    ['fora da pasta kyc', url('avatars%2Fuser-123%2Fa.jpg')],
    ['subpasta', url('kyc%2Fuser-123%2Fx%2Fa.jpg')],
    ['subida de diretório', url('kyc%2Fuser-123%2F..')],
    ['pasta sem arquivo', url('kyc%2Fuser-123')],
    ['nome com caracteres inválidos', url('kyc%2Fuser-123%2Fa%20b.jpg')],
    ['codificação inválida', url('kyc%2Fuser-123%2F%E0%A4%A.jpg')],
    ['metadados em vez do arquivo', url('kyc%2Fuser-123%2Fa.jpg', { query: '' })],
    ['URL longa demais', url(`kyc%2Fuser-123%2F${'a'.repeat(2100)}.jpg`)],
  ])('rejeita %s', (_, value) => {
    expect(parseKycDocumentUrl(value, OPTIONS)).toBeNull();
  });
});
