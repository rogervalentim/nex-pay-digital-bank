import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing, typography } from '@/lib/theme';

/** Progresso do cadastro multi-etapas ("Etapa 1 de 3 · Dados pessoais"). */
export function StepIndicator({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <View
      style={styles.container}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: steps.length, now: current + 1 }}
      accessibilityLabel={`Etapa ${current + 1} de ${steps.length}: ${steps[current] ?? ''}`}
    >
      <View style={styles.bars}>
        {steps.map((step, index) => (
          <View
            key={step}
            style={[
              styles.bar,
              { backgroundColor: index <= current ? colors.primary : colors.border },
            ]}
          />
        ))}
      </View>
      <Text style={typography.caption}>
        Etapa {current + 1} de {steps.length} · {steps[current]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  bars: { flexDirection: 'row', gap: spacing.xs },
  bar: { flex: 1, height: 4, borderRadius: radius.pill },
});
