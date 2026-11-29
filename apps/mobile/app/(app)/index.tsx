import Ionicons from '@expo/vector-icons/Ionicons';
import { formatBRL, TRANSACTION_TYPE_LABELS } from '@nexpay/shared';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/components/providers/session-provider';
import { TransactionRow } from '@/components/statement/transaction-row';
import { ChoiceChips, type ChoiceOption } from '@/components/ui/choice-chips';
import { Banner, EmptyState, LoadingView } from '@/components/ui/feedback';
import { useBalanceVisibility } from '@/hooks/use-balance-visibility';
import { useLiveQuery } from '@/hooks/use-live-query';
import { buildStatementSections, type StatementFilter } from '@/lib/statement';
import { colors, radius, spacing, typography } from '@/lib/theme';
import { statementSource } from '@/services/transactions';

const FILTERS: readonly ChoiceOption<StatementFilter>[] = [
  { value: 'ALL', label: 'Tudo' },
  { value: 'PIX_OUT', label: TRANSACTION_TYPE_LABELS.PIX_OUT },
  { value: 'PIX_IN', label: TRANSACTION_TYPE_LABELS.PIX_IN },
  { value: 'CONSIGNADO_CREDIT', label: 'Consignado' },
  { value: 'KYC_BONUS', label: 'Bônus' },
];

function QuickAction({
  icon,
  label,
  onPress,
}: {
  icon: 'swap-horizontal' | 'cash';
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={20} color={colors.textOnPrimary} />
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const account = useAccount();
  const { hidden, toggle } = useBalanceVisibility();
  const [filter, setFilter] = useState<StatementFilter>('ALL');

  const source = useMemo(() => statementSource(account.uid), [account.uid]);
  const statement = useLiveQuery(source);
  const sections = useMemo(
    () => buildStatementSections(statement.data, filter),
    [statement.data, filter],
  );
  const firstName = account.fullName.split(' ')[0] ?? account.fullName;

  const header = (
    <View style={styles.headerContainer}>
      <View style={styles.balanceCard}>
        <Text style={styles.greeting}>Olá, {firstName}</Text>
        <View style={styles.balanceRow}>
          <View>
            <Text style={styles.balanceLabel}>Saldo disponível</Text>
            <Text
              style={styles.balance}
              accessibilityLabel={hidden ? 'Saldo oculto' : `Saldo ${formatBRL(account.balance)}`}
            >
              {hidden ? 'R$ ••••••' : formatBRL(account.balance)}
            </Text>
          </View>
          <Pressable
            onPress={toggle}
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Mostrar saldo' : 'Ocultar saldo'}
            hitSlop={12}
          >
            <Ionicons name={hidden ? 'eye-off' : 'eye'} size={24} color={colors.textOnPrimary} />
          </Pressable>
        </View>
        <View style={styles.actions}>
          <QuickAction icon="swap-horizontal" label="Pix" onPress={() => router.push('/pix')} />
          <QuickAction icon="cash" label="Consignado" onPress={() => router.push('/consignado')} />
        </View>
      </View>

      <Text style={[typography.heading, styles.sectionTitle]}>Extrato</Text>
      <ChoiceChips
        label="Filtrar extrato por tipo"
        options={FILTERS}
        value={filter}
        onChange={setFilter}
      />
      {statement.status === 'error' ? (
        <Banner tone="danger" title="Não foi possível atualizar o extrato">
          {statement.error}
        </Banner>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => <Text style={styles.dayHeader}>{section.title}</Text>}
        renderItem={({ item }) => (
          <TransactionRow
            transaction={item}
            hidden={hidden}
            onPress={
              item.type === 'PIX_OUT' ? () => router.push(`/pix/comprovante/${item.id}`) : undefined
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          statement.status === 'loading' ? (
            <View style={styles.loading}>
              <LoadingView label="Carregando extrato" />
            </View>
          ) : (
            <EmptyState
              icon="receipt-outline"
              title={filter === 'ALL' ? 'Nenhuma movimentação ainda' : 'Nada por aqui'}
              description={
                filter === 'ALL'
                  ? 'Seus lançamentos aparecem aqui em tempo real.'
                  : 'Nenhum lançamento deste tipo.'
              }
            />
          )
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  list: { paddingBottom: spacing.xxl },
  headerContainer: { padding: spacing.lg, gap: spacing.md },
  balanceCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
  },
  greeting: { ...typography.heading, color: colors.textOnPrimary },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  balanceLabel: { ...typography.caption, color: colors.primarySoft },
  balance: { ...typography.display, color: colors.textOnPrimary },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  actionLabel: { ...typography.bodyStrong, color: colors.textOnPrimary },
  sectionTitle: { marginTop: spacing.sm },
  dayHeader: {
    ...typography.caption,
    fontWeight: '600',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: 72 },
  loading: { height: 160 },
});
