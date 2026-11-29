import { FirebaseError } from 'firebase/app';

/** Erro de regra de negócio com mensagem pronta para o analista. */
export class DomainError extends Error {
  override readonly name = 'DomainError';
}

const FIREBASE_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/user-disabled': 'Este usuário foi desativado.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  'auth/network-request-failed': 'Falha de conexão. Verifique sua internet.',
  'auth/operation-not-allowed': 'Este método de acesso não está habilitado no Firebase.',
  'auth/admin-restricted-operation': 'O acesso demo está desabilitado no Firebase.',
  'permission-denied': 'Você não tem permissão para esta operação.',
  unavailable: 'Serviço indisponível no momento. Tente novamente.',
  'deadline-exceeded': 'A operação demorou demais. Tente novamente.',
  aborted: 'Conflito com outra operação simultânea. Tente novamente.',
  'failed-precondition':
    'Índice do Firestore ausente ou em criação. Publique firestore.indexes.json.',
  'not-found': 'Registro não encontrado.',
};

/** Converte qualquer erro em mensagem pt-BR exibível. */
export function toUserMessage(error: unknown): string {
  if (error instanceof DomainError) return error.message;
  if (error instanceof FirebaseError) {
    return FIREBASE_MESSAGES[error.code] ?? `Erro inesperado (${error.code}).`;
  }
  return 'Erro inesperado. Tente novamente.';
}
