'use client';

import { AUDIT_ACTION_LABELS, formatBRL, type AuditAction, type AuditLog } from '@nexpay/shared';
import { FilterXIcon } from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeader } from '@/components/page-header';
import { AuditActionBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Alert, EmptyState, TableSkeleton } from '@/components/ui/feedback';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/use-live-query';
import { AUDIT_LOG_LIMIT, auditLogSource } from '@/lib/firestore/audit';
import { formatDateTime, toLocalDateKey } from '@/lib/format';

interface Filters {
  action: AuditAction | 'ALL';
  analystId: string;
  search: string;
  from: string;
  to: string;
}

const EMPTY_FILTERS: Filters = { action: 'ALL', analystId: 'ALL', search: '', from: '', to: '' };
const AUDIT_ACTIONS = Object.keys(AUDIT_ACTION_LABELS) as AuditAction[];

function applyFilters(logs: readonly AuditLog[], filters: Filters): AuditLog[] {
  const search = filters.search.trim().toLowerCase();
  return logs.filter((log) => {
    if (filters.action !== 'ALL' && log.action !== filters.action) return false;
    if (filters.analystId !== 'ALL' && log.analystId !== filters.analystId) return false;
    const day = toLocalDateKey(log.createdAt);
    if (filters.from && day < filters.from) return false;
    if (filters.to && day > filters.to) return false;
    if (search) {
      const haystack = [log.accountName, log.accountId, log.targetId, log.notes ?? '']
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

export default function AuditPage() {
  const logs = useLiveQuery(auditLogSource);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  const analysts = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of logs.data) map.set(log.analystId, log.analystLabel);
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
  }, [logs.data]);

  const filtered = useMemo(() => applyFilters(logs.data, filters), [logs.data, filters]);
  const hasFilters = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  const update = <K extends keyof Filters>(key: K, value: Filters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  return (
    <>
      <PageHeader
        title="Auditoria"
        description={`Histórico imutável das decisões dos analistas (últimos ${AUDIT_LOG_LIMIT} registros).`}
        actions={
          logs.status === 'ready' ? (
            <Badge variant="secondary">
              {filtered.length} de {logs.data.length} registros
            </Badge>
          ) : null
        }
      />

      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex flex-col gap-2 lg:col-span-2">
            <Label htmlFor="audit-search">Buscar</Label>
            <Input
              id="audit-search"
              placeholder="Cliente, ID da conta/proposta ou observação"
              value={filters.search}
              onChange={(e) => update('search', e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="audit-action">Ação</Label>
            <NativeSelect
              id="audit-action"
              value={filters.action}
              onChange={(e) => update('action', e.target.value as Filters['action'])}
            >
              <option value="ALL">Todas</option>
              {AUDIT_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {AUDIT_ACTION_LABELS[action]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="audit-analyst">Analista</Label>
            <NativeSelect
              id="audit-analyst"
              value={filters.analystId}
              onChange={(e) => update('analystId', e.target.value)}
            >
              <option value="ALL">Todos</option>
              {analysts.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor="audit-from">De</Label>
              <Input
                id="audit-from"
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(e) => update('from', e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="audit-to">Até</Label>
              <Input
                id="audit-to"
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(e) => update('to', e.target.value)}
              />
            </div>
          </div>
          {hasFilters ? (
            <div className="sm:col-span-2 lg:col-span-5">
              <Button variant="ghost" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
                <FilterXIcon aria-hidden /> Limpar filtros
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {logs.status === 'error' ? (
        <Alert variant="destructive" title="Não foi possível carregar a auditoria">
          {logs.error}
        </Alert>
      ) : null}

      <Card className="py-2">
        <CardContent className="px-2">
          {logs.status === 'loading' ? (
            <TableSkeleton />
          ) : filtered.length === 0 ? (
            <EmptyState
              title={
                hasFilters
                  ? 'Nenhum registro corresponde aos filtros'
                  : 'Nenhuma decisão registrada'
              }
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data/hora</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Analista</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Observações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </TableCell>
                    <TableCell>
                      <AuditActionBadge action={log.action} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{log.accountName}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {log.targetId}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{log.analystLabel}</TableCell>
                    <TableCell className="text-right">
                      {log.amount !== undefined ? formatBRL(log.amount) : '—'}
                    </TableCell>
                    <TableCell className="max-w-xs truncate whitespace-normal text-muted-foreground">
                      {log.notes ?? '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
