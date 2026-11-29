import type { Cents, ISODateString } from './common';

/** Decisões de analistas registradas na trilha de auditoria. */
export type AuditAction = 'KYC_APPROVED' | 'KYC_REJECTED' | 'CREDIT_APPROVED' | 'CREDIT_REJECTED';

/**
 * Documento `audit_logs/{id}`: registro imutável gravado na mesma transação da decisão.
 */
export interface AuditLog {
  id: string;
  action: AuditAction;
  /** Documento alvo da decisão (uid do usuário ou id da proposta). */
  targetId: string;
  accountId: string;
  accountName: string;
  analystId: string;
  /** Identificação legível do analista (e-mail ou "Acesso Demo"). */
  analystLabel: string;
  /** Valor creditado na decisão, quando houver (bônus de KYC ou consignado). */
  amount?: Cents;
  notes?: string;
  createdAt: ISODateString;
}
