import {
  formatBRL,
  formatPixKey,
  parsePixKey,
  PIX_KEY_TYPE_LABELS,
  type Transaction,
} from '@nexpay/shared';

import { formatDateTime } from './format';

/** Texto do comprovante para compartilhamento (chave CPF parcialmente oculta). */
export function receiptText(transaction: Transaction, senderName: string): string {
  const key = transaction.pixKey ? parsePixKey(transaction.pixKey) : null;
  return [
    'Comprovante de Pix — NexPay',
    `Valor: ${formatBRL(transaction.amount)}`,
    `Data: ${formatDateTime(transaction.createdAt)}`,
    `De: ${senderName}`,
    key ? `Para (${PIX_KEY_TYPE_LABELS[key.type]}): ${formatPixKey(key, { masked: true })}` : null,
    transaction.description ? `Mensagem: ${transaction.description}` : null,
    `ID da transação: ${transaction.id}`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}
