import {
  FIREBASE_STORAGE_EMULATOR_ORIGINS,
  FIREBASE_STORAGE_ORIGIN,
  parseKycDocumentUrl,
  type OnboardingAddress,
  type OnboardingPersonalData,
  type UserAccount,
} from '@nexpay/shared';
import { createUserWithEmailAndPassword, type Auth } from 'firebase/auth';
import { doc, setDoc, updateDoc, type Firestore } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable, type FirebaseStorage } from 'firebase/storage';

import type { ClientEnv } from '@/lib/env';
import { DomainError } from '@/lib/errors';

import { COLLECTIONS } from './collections';

export interface SignUpData {
  personal: OnboardingPersonalData;
  address: OnboardingAddress;
  /** Ausente quando a conta de autenticação já existe (cadastro retomado). */
  password?: string;
}

/**
 * Cria a conta de autenticação (se necessário) e o documento `users/{uid}`
 * com status `PENDING_KYC` e saldo zerado — exatamente o que as regras aceitam.
 */
export async function createAccount(auth: Auth, db: Firestore, data: SignUpData): Promise<string> {
  let user = auth.currentUser;
  if (!user) {
    if (!data.password) throw new DomainError('Informe uma senha para criar a conta.');
    user = (await createUserWithEmailAndPassword(auth, data.personal.email, data.password)).user;
  } else if (user.email?.toLowerCase() !== data.personal.email) {
    throw new DomainError(`Use o e-mail ${user.email ?? ''} para concluir este cadastro.`);
  }

  const now = new Date().toISOString();
  const account: UserAccount = {
    uid: user.uid,
    fullName: data.personal.fullName,
    cpf: data.personal.cpf,
    email: data.personal.email,
    phone: data.personal.phone,
    address: data.address,
    accountStatus: 'PENDING_KYC',
    balance: 0,
    monthlyIncome: data.personal.monthlyIncome,
    createdAt: now,
    updatedAt: now,
  };
  await setDoc(doc(db, COLLECTIONS.users, user.uid), account);
  return user.uid;
}

// ─────────────────────────── Documento KYC ──────────────────────────

export const KYC_MAX_FILE_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export interface KycFile {
  uri: string;
  mimeType: string;
  /** Tamanho informado pelo seletor, quando disponível. */
  size?: number;
}

/** Valida tipo e tamanho antes do envio (as mesmas restrições de storage.rules). */
export function checkKycFile(file: Pick<KycFile, 'mimeType' | 'size'>): string | null {
  if (!EXTENSIONS[file.mimeType]) return 'Envie uma foto (JPG, PNG ou WebP) ou um PDF.';
  if (file.size !== undefined && file.size >= KYC_MAX_FILE_BYTES) {
    return 'O arquivo deve ter no máximo 10 MB.';
  }
  return null;
}

/**
 * URL do emulador vista pelo aparelho (ex: 10.0.2.2 no Android) → endereço local
 * do computador, que é de onde o backoffice abre o documento.
 */
function toBackofficeUrl(url: string, env: ClientEnv): string {
  if (!env.useEmulators) return url;
  return url.replace(`http://${env.emulatorHost}:9199`, FIREBASE_STORAGE_EMULATOR_ORIGINS[0]);
}

/**
 * Envia o documento para `kyc/{uid}/` e grava a URL de download na conta.
 * Cada envio usa um nome novo: arquivos já enviados são imutáveis.
 */
export async function uploadKycDocument(
  services: { db: Firestore; storage: FirebaseStorage },
  env: ClientEnv,
  uid: string,
  file: KycFile,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  const invalid = checkKycFile(file);
  if (invalid) throw new DomainError(invalid);

  const blob = await (await fetch(file.uri)).blob();
  const sizeError = checkKycFile({ mimeType: file.mimeType, size: blob.size });
  if (sizeError) throw new DomainError(sizeError);

  const fileName = `documento-${Date.now()}.${EXTENSIONS[file.mimeType] ?? 'bin'}`;
  const objectRef = ref(services.storage, `kyc/${uid}/${fileName}`);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(objectRef, blob, { contentType: file.mimeType });
    task.on(
      'state_changed',
      (snapshot) => onProgress?.(snapshot.bytesTransferred / Math.max(snapshot.totalBytes, 1)),
      reject,
      () => resolve(),
    );
  });

  const url = toBackofficeUrl(await getDownloadURL(objectRef), env);
  const allowedOrigins = env.useEmulators
    ? [FIREBASE_STORAGE_ORIGIN, ...FIREBASE_STORAGE_EMULATOR_ORIGINS]
    : [FIREBASE_STORAGE_ORIGIN];
  if (!parseKycDocumentUrl(url, { bucket: env.firebase.storageBucket, uid, allowedOrigins })) {
    throw new DomainError('O endereço do documento enviado não foi reconhecido.');
  }

  await updateDoc(doc(services.db, COLLECTIONS.users, uid), {
    kycDocumentUrl: url,
    updatedAt: new Date().toISOString(),
  });
}
