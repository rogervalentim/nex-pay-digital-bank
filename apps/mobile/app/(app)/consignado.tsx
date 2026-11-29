import { zodResolver } from '@hookform/resolvers/zod';
import {
  CONSIGNADO_ALLOWED_INSTALLMENTS,
  CONSIGNADO_DEFAULT_MONTHLY_RATE,
  CONSIGNADO_MIN_AMOUNT_CENTS,
  createConsignadoProposalSchema,
  formatBRL,
  simulateConsignado,
  type ConsignadoInstallments,
  type ConsignadoProposalFormData,
} from '@nexpay/shared';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { ProposalCard } from '@/components/consignado/proposal-card';
import { useAccount } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Banner, Card, DetailRow, LoadingView } from '@/components/ui/feedback';
import { FormMoneyField } from '@/components/ui/form-fields';
import { Screen } from '@/components/ui/screen';
import { useLiveQuery } from '@/hooks/use-live-query';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { formatPercent } from '@/lib/format';
import { colors, radius, spacing, typography } from '@/lib/theme';
import { committedInstallmentsOf, myProposalsSource, submitProposal } from '@/services/consignado';

const INSTALLMENT_OPTIONS = CONSIGNADO_ALLOWED_INSTALLMENTS.map((value) => ({
  value,
  label: `${value}x`,
}));

type FormInput = { requestedAmount: number; installments: ConsignadoInstallments };

function MarginMeter({ ratio }: { ratio: number }) {
  const clamped = Math.min(Math.max(ratio, 0), 1);
  const over = ratio > 1;
  return (
    <View
      style={styles.meterTrack}
      accessibilityRole="progressbar"
      accessibilityLabel="Uso da margem consignável"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
    >
      <View
        style={[
          styles.meterFill,
          { width: `${clamped * 100}%`, backgroundColor: over ? colors.danger : colors.success },
        ]}
      />
    </View>
  );
}

export default function ConsignadoScreen() {
  const account = useAccount();
  const source = useMemo(() => myProposalsSource(account.uid), [account.uid]);
  const proposals = useLiveQuery(source);
  const committed = committedInstallmentsOf(account, proposals.data);
  const pending = proposals.data.some((p) => p.status === 'UNDER_REVIEW');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; message: string } | null>(
    null,
  );

  // Validação de margem (35% da renda, descontado o já comprometido) via @nexpay/shared.
  const schema = useMemo(
    () =>
      createConsignadoProposalSchema({
        monthlyIncome: account.monthlyIncome,
        interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
        committedInstallments: committed,
      }),
    [account.monthlyIncome, committed],
  );

  const { control, handleSubmit, formState } = useForm<
    FormInput,
    unknown,
    ConsignadoProposalFormData
  >({
    resolver: zodResolver(schema),
    defaultValues: { requestedAmount: 1_000_000, installments: 24 },
  });
  const [requestedAmount, installments] = useWatch({
    control,
    name: ['requestedAmount', 'installments'],
  });

  const simulation = useMemo(
    () =>
      simulateConsignado({
        requestedAmount: Math.max(requestedAmount, 0),
        installments,
        interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
        monthlyIncome: account.monthlyIncome,
        committedInstallments: committed,
      }),
    [requestedAmount, installments, account.monthlyIncome, committed],
  );

  const onSubmit = handleSubmit(async (data) => {
    setFeedback(null);
    try {
      await submitProposal(getFirebase().db, account, data, proposals.data);
      setFeedback({
        tone: 'success',
        message: 'Proposta enviada! Acompanhe a análise logo abaixo.',
      });
    } catch (error) {
      setFeedback({ tone: 'danger', message: toUserMessage(error) });
    }
  });

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text style={typography.title}>Crédito consignado</Text>
        <Text style={typography.caption}>
          Taxa de {formatPercent(CONSIGNADO_DEFAULT_MONTHLY_RATE, 1)} ao mês · parcela de até 35% da
          sua renda.
        </Text>
      </View>

      <Card>
        <FormMoneyField
          control={control}
          name="requestedAmount"
          label="Quanto você precisa?"
          hint={`Mínimo de ${formatBRL(CONSIGNADO_MIN_AMOUNT_CENTS)}.`}
        />
        <Text style={typography.label}>Em quantas parcelas?</Text>
        <Controller
          control={control}
          name="installments"
          render={({ field }) => (
            <ChoiceChips
              label="Número de parcelas"
              options={INSTALLMENT_OPTIONS}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </Card>

      <Card>
        <View style={styles.installment}>
          <Text style={typography.caption}>Parcela mensal</Text>
          <Text style={typography.display}>{formatBRL(simulation.monthlyInstallmentAmount)}</Text>
        </View>
        <DetailRow label="Total a pagar" value={formatBRL(simulation.totalPayable)} />
        <DetailRow label="Juros no período" value={formatBRL(simulation.totalInterest)} />
        <View style={styles.marginBlock}>
          <DetailRow label="Margem disponível" value={formatBRL(simulation.availableMargin)} />
          <MarginMeter ratio={simulation.marginUsageRatio} />
          <Text style={typography.caption}>
            {simulation.isWithinMargin
              ? `A parcela usa ${formatPercent(simulation.marginUsageRatio, 0)} da sua margem.`
              : `Acima da margem. Neste prazo, você pode contratar até ${formatBRL(simulation.maxLoanAmount)}.`}
          </Text>
        </View>
      </Card>

      {feedback ? <Banner tone={feedback.tone} title={feedback.message} /> : null}
      {pending ? (
        <Banner tone="warning" title="Você já tem uma proposta em análise">
          Aguarde a decisão para solicitar um novo crédito.
        </Banner>
      ) : null}

      <Button
        title="Solicitar crédito"
        icon="checkmark-done"
        loading={formState.isSubmitting}
        disabled={pending || proposals.status === 'loading'}
        onPress={() => void onSubmit()}
      />

      <Text style={[typography.heading, styles.listTitle]}>Minhas propostas</Text>
      {proposals.status === 'loading' ? (
        <View style={styles.loading}>
          <LoadingView label="Carregando propostas" />
        </View>
      ) : proposals.status === 'error' ? (
        <Banner tone="danger" title="Não foi possível carregar suas propostas">
          {proposals.error}
        </Banner>
      ) : proposals.data.length === 0 ? (
        <Text style={typography.caption}>Você ainda não solicitou crédito.</Text>
      ) : (
        proposals.data.map((proposal) => <ProposalCard key={proposal.id} proposal={proposal} />)
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  installment: { gap: spacing.xs },
  marginBlock: { gap: spacing.sm, paddingTop: spacing.sm },
  meterTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  meterFill: { height: '100%', borderRadius: radius.pill },
  listTitle: { marginTop: spacing.md },
  loading: { height: 120 },
});
