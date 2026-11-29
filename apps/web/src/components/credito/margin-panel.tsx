import {
  calculateMaxMonthlyInstallment,
  formatBRL,
  type ConsignadoSimulation,
  type Cents,
} from '@nexpay/shared';

import { DetailItem } from '@/components/page-header';
import { formatPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Painel de comprometimento da margem consignável (35% da renda). */
export function MarginPanel({
  monthlyIncome,
  committedInstallments,
  simulation,
}: {
  monthlyIncome: Cents;
  committedInstallments: Cents;
  simulation: ConsignadoSimulation;
}) {
  const maxInstallment = calculateMaxMonthlyInstallment(monthlyIncome);
  const usedAfter = committedInstallments + simulation.monthlyInstallmentAmount;
  const usageOfIncome = monthlyIncome > 0 ? usedAfter / monthlyIncome : Number.POSITIVE_INFINITY;
  const barWidth = Math.min(100, maxInstallment > 0 ? (usedAfter / maxInstallment) * 100 : 100);
  const committedWidth = Math.min(
    100,
    maxInstallment > 0 ? (committedInstallments / maxInstallment) * 100 : 0,
  );

  return (
    <section aria-labelledby="margin-title" className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h3 id="margin-title" className="text-sm font-semibold">
          Margem consignável
        </h3>
        <span
          className={cn(
            'text-sm font-medium',
            simulation.isWithinMargin ? 'text-success' : 'text-destructive',
          )}
        >
          {formatPercent(usageOfIncome)} da renda comprometida
        </span>
      </div>

      <div
        className="relative h-2.5 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label="Uso da margem consignável"
        aria-valuemin={0}
        aria-valuemax={maxInstallment}
        aria-valuenow={usedAfter}
      >
        <div
          className={cn(
            'absolute inset-y-0 left-0 rounded-full',
            simulation.isWithinMargin ? 'bg-success' : 'bg-destructive',
          )}
          style={{ width: `${barWidth}%` }}
        />
        <div
          className="absolute inset-y-0 left-0 bg-foreground/30"
          style={{ width: `${committedWidth}%` }}
        />
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <DetailItem label="Renda declarada">{formatBRL(monthlyIncome)}</DetailItem>
        <DetailItem label="Limite (35%)">{formatBRL(maxInstallment)}</DetailItem>
        <DetailItem label="Já comprometido">{formatBRL(committedInstallments)}</DetailItem>
        <DetailItem label="Disponível">{formatBRL(simulation.availableMargin)}</DetailItem>
      </dl>
    </section>
  );
}
