import {
  formatBRL,
  LOAN_STATUS_LABELS,
  type ConsignadoRequest,
  type LoanStatus,
} from '@nexpay/shared';
import { StyleSheet, Text, View } from 'react-native';

import { Badge, Card, DetailRow } from '@/components/ui/feedback';
import { formatDateTime } from '@/lib/format';
import { spacing, typography } from '@/lib/theme';

const TONES: Record<LoanStatus, 'warning' | 'success' | 'danger'> = {
  UNDER_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
};

export function ProposalCard({ proposal }: { proposal: ConsignadoRequest }) {
  return (
    <Card>
      <View style={styles.header}>
        <Text style={typography.heading}>{formatBRL(proposal.requestedAmount)}</Text>
        <Badge tone={TONES[proposal.status]} label={LOAN_STATUS_LABELS[proposal.status]} />
      </View>
      <DetailRow
        label="Parcelas"
        value={`${proposal.installments}x de ${formatBRL(proposal.monthlyInstallmentAmount)}`}
      />
      <DetailRow label="Solicitada em" value={formatDateTime(proposal.createdAt)} />
      {proposal.status === 'REJECTED' && proposal.reviewNotes ? (
        <Text style={typography.caption}>Motivo: {proposal.reviewNotes}</Text>
      ) : null}
      {proposal.status === 'APPROVED' ? (
        <Text style={typography.caption}>Valor creditado na sua conta.</Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
});
