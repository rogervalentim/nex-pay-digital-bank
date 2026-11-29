import {
  ACCOUNT_STATUS_LABELS,
  AUDIT_ACTION_LABELS,
  LOAN_STATUS_LABELS,
  type AccountStatus,
  type AuditAction,
  type LoanStatus,
} from '@nexpay/shared';

import { Badge } from '@/components/ui/badge';

type Variant = 'warning' | 'success' | 'destructive';

const STATUS_VARIANT: Record<AccountStatus | LoanStatus, Variant> = {
  PENDING_KYC: 'warning',
  UNDER_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'destructive',
};

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{ACCOUNT_STATUS_LABELS[status]}</Badge>;
}

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{LOAN_STATUS_LABELS[status]}</Badge>;
}

export function AuditActionBadge({ action }: { action: AuditAction }) {
  const variant: Variant = action.endsWith('APPROVED') ? 'success' : 'destructive';
  return <Badge variant={variant}>{AUDIT_ACTION_LABELS[action]}</Badge>;
}
