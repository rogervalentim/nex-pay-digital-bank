import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/lib/theme';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const TONES: Record<
  Tone,
  { background: string; foreground: string; icon: ComponentProps<typeof Ionicons>['name'] }
> = {
  info: { background: colors.primarySoft, foreground: colors.primary, icon: 'information-circle' },
  success: { background: colors.successSoft, foreground: colors.success, icon: 'checkmark-circle' },
  warning: { background: colors.warningSoft, foreground: colors.warning, icon: 'time' },
  danger: { background: colors.dangerSoft, foreground: colors.danger, icon: 'alert-circle' },
};

export function Banner({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title: string;
  children?: ReactNode;
}) {
  const palette = TONES[tone];
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: palette.background }]}
    >
      <Ionicons name={palette.icon} size={20} color={palette.foreground} />
      <View style={styles.bannerText}>
        <Text style={[typography.bodyStrong, { color: palette.foreground }]}>{title}</Text>
        {children ? (
          <Text style={[typography.body, { color: palette.foreground }]}>{children}</Text>
        ) : null}
      </View>
    </View>
  );
}

export function Badge({ tone, label }: { tone: Tone; label: string }) {
  const palette = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.background }]}>
      <Text style={[styles.badgeText, { color: palette.foreground }]}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  description,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  description?: string;
}) {
  return (
    <View style={styles.empty}>
      <Ionicons name={icon} size={32} color={colors.textMuted} />
      <Text style={typography.heading}>{title}</Text>
      {description ? <Text style={[typography.caption, styles.center]}>{description}</Text> : null}
    </View>
  );
}

export function LoadingView({ label = 'Carregando' }: { label?: string }) {
  return (
    <View style={styles.loading} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.primary} />
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function DetailRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View style={styles.detailRow}>
      <Text style={typography.caption}>{label}</Text>
      {typeof value === 'string' ? (
        <Text style={[typography.bodyStrong, styles.detailValue]}>{value}</Text>
      ) : (
        value
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    alignItems: 'flex-start',
  },
  bannerText: { flex: 1, gap: 2 },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl },
  center: { textAlign: 'center' },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  detailValue: { flexShrink: 1, textAlign: 'right' },
});
