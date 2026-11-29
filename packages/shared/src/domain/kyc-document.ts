/**
 * Documentos de KYC ficam no Firebase Storage em `kyc/{uid}/{arquivo}` e o
 * documento `users/{uid}` guarda a URL de download. Como a URL é gravada pelo
 * próprio cliente, quem a exibe (backoffice) precisa confirmar que ela aponta
 * para o bucket do projeto e para a pasta do dono da conta — nunca para um
 * endereço arbitrário. As mesmas restrições estão em firestore.rules.
 */

/** Origem das URLs de download do Firebase Storage em produção. */
export const FIREBASE_STORAGE_ORIGIN = 'https://firebasestorage.googleapis.com';

/** Origens do Storage Emulator local (porta padrão do firebase.json). */
export const FIREBASE_STORAGE_EMULATOR_ORIGINS = [
  'http://127.0.0.1:9199',
  'http://localhost:9199',
] as const;

const FILE_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;
const MAX_URL_LENGTH = 2048;

export interface KycDocumentUrlOptions {
  /** Bucket do projeto (ex: `nexpay.firebasestorage.app`). */
  bucket: string;
  /** Dono da conta: o arquivo precisa estar em `kyc/{uid}/`. */
  uid: string;
  /** Origens aceitas. Padrão: somente o Storage de produção. */
  allowedOrigins?: readonly string[];
}

export interface KycDocumentRef {
  /** Caminho do objeto no bucket (`kyc/{uid}/{arquivo}`). */
  objectPath: string;
  fileName: string;
  isPdf: boolean;
}

/** Valida a URL de download do documento KYC; devolve `null` se não for confiável. */
export function parseKycDocumentUrl(
  value: string,
  { bucket, uid, allowedOrigins = [FIREBASE_STORAGE_ORIGIN] }: KycDocumentUrlOptions,
): KycDocumentRef | null {
  if (value.length > MAX_URL_LENGTH) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!allowedOrigins.includes(url.origin) || url.username || url.password || url.hash) {
    return null;
  }

  const prefix = `/v0/b/${bucket}/o/`;
  if (!url.pathname.startsWith(prefix)) return null;

  let objectPath: string;
  try {
    objectPath = decodeURIComponent(url.pathname.slice(prefix.length));
  } catch {
    return null;
  }

  const [folder, owner, fileName, ...rest] = objectPath.split('/');
  if (
    folder !== 'kyc' ||
    owner !== uid ||
    fileName === undefined ||
    rest.length > 0 ||
    !FILE_NAME_PATTERN.test(fileName) ||
    /^\.+$/.test(fileName)
  ) {
    return null;
  }
  if (url.searchParams.get('alt') !== 'media') return null;

  return { objectPath, fileName, isPdf: fileName.toLowerCase().endsWith('.pdf') };
}
