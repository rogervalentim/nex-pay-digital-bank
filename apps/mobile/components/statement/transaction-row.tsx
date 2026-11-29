import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatBRL,
  isCreditTransaction,
  TRANSACTION_TYPE_LABELS,
  type Transaction,
  type TransactionType,
} from '@nexpay/shared';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatTime } from '@/lib/format';
import { colors, radius, spacing, typography } from '@/lib/theme';

const ICONS: Record<TransactionType, ComponentProps<typeof Ionicons>['name']> = {
  PIX_IN: 'arrow-down',
  PIX_OUT: 'arrow-up',
  CONSIGNADO_CREDIT: 'cash',
  KYC_BONUS: 'gift',
};

export function TransactionRow({
  transaction,
  hidden,
  onPress,
}: {
  transaction: Transaction;
  hidden: boolean;
  onPress?: () => void;
}) {
  const credit = isCreditTransaction(transaction.type);
  const amount = `${credit ? '+' : '−'} ${formatBRL(transaction.amount)}`;
  const label = TRANSACTION_TYPE_LABELS[transaction.type];

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}, ${transaction.description}, ${hidden ? 'valor oculto' : amount}, às ${formatTime(transaction.createdAt)}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View
        style={[styles.icon, { backgroundColor: credit ? colors.successSoft : colors.primarySoft }]}
      >
        <Ionicons
          name={ICONS[transaction.type]}
          size={18}
          color={credit ? colors.credit : colors.primary}
        />
      </View>
      <View style={styles.text}>
        <Text style={typography.bodyStrong}>{label}</Text>
        <Text style={typography.caption} numberOfLines={1}>
          {transaction.description}
        </Text>
      </View>
      <View style={styles.amount}>
        <Text style={[typography.bodyStrong, { color: credit ? colors.credit : colors.debit }]}>
          {hidden ? '••••' : amount}
        </Text>
        <Text style={typography.caption}>{formatTime(transaction.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
  },
  pressed: { backgroundColor: colors.background },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: 2 },
  amount: { alignItems: 'flex-end', gap: 2 },
});
