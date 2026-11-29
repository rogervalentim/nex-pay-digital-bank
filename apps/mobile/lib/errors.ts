/** Erro de regra de negócio com mensagem pronta para o cliente. */
export class DomainError extends Error {
  override name = 'DomainError';
}

const FIREBASE_MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/user-disabled': 'Esta conta foi desativada.',
  'auth/email-already-in-use': 'Já existe uma conta com este e-mail.',
  'auth/weak-password': 'Escolha uma senha mais forte.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'permission-denied': 'Operação não permitida para sua conta.',
  unavailable: 'Serviço indisponível no momento. Verifique sua conexão.',
  'storage/unauthorized': 'Envio não permitido. Verifique o arquivo e tente novamente.',
  'storage/canceled': 'Envio cancelado.',
  'storage/retry-limit-exceeded': 'A conexão caiu durante o envio. Tente novamente.',
};

function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const { code } = error;
    if (typeof code === 'string') return code;
  }
  return null;
}

/** Converte qualquer erro em mensagem amigável em pt-BR. */
export function toUserMessage(error: unknown): string {
  if (error instanceof DomainError) return error.message;
  const code = errorCode(error);
  if (code) {
    const message = FIREBASE_MESSAGES[code] ?? FIREBASE_MESSAGES[code.replace(/^firestore\//, '')];
    if (message) return message;
  }
  return 'Erro inesperado. Tente novamente.';
}
