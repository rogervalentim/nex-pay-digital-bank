import type { Transaction, TransactionType } from '@nexpay/shared';

import { formatDayLabel, toLocalDateKey } from './format';

export type StatementFilter = 'ALL' | TransactionType;

export interface StatementSection {
  key: string;
  title: string;
  data: Transaction[];
}

/** Filtra por tipo e agrupa por dia (fuso de Brasília), mantendo a ordem recebida. */
export function buildStatementSections(
  transactions: readonly Transaction[],
  filter: StatementFilter,
): StatementSection[] {
  const sections = new Map<string, StatementSection>();
  for (const transaction of transactions) {
    if (filter !== 'ALL' && transaction.type !== filter) continue;
    const key = toLocalDateKey(transaction.createdAt);
    let section = sections.get(key);
    if (!section) {
      section = { key, title: formatDayLabel(transaction.createdAt), data: [] };
      sections.set(key, section);
    }
    section.data.push(transaction);
  }
  return [...sections.values()];
}
