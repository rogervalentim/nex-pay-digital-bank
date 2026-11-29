'use client';

import { formatBRL } from '@nexpay/shared';
import {
  ArrowRightIcon,
  BanknoteIcon,
  ClipboardCheckIcon,
  HandCoinsIcon,
  UserCheckIcon,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { PageHeader } from '@/components/page-header';
import { useAnalyst } from '@/components/providers/auth-provider';
import { AuditActionBadge } from '@/components/status-badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, EmptyState, Skeleton } from '@/components/ui/feedback';
import { useLiveQuery, type LiveQueryState } from '@/hooks/use-live-query';
import { auditLogSource } from '@/lib/firestore/audit';
import { creditQueueSource } from '@/lib/firestore/credit';
import { pendingKycSource } from '@/lib/firestore/kyc';
import { formatDateTime, toLocalDateKey } from '@/lib/format';

function StatCard({
  title,
  icon: Icon,
  state,
  value,
  hint,
  href,
}: {
  title: string;
  icon: LucideIcon;
  state: LiveQueryState<unknown>;
  value: ReactNode;
  hint?: string;
  href?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardDescription>{title}</CardDescription>
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        {state.status === 'loading' ? (
          <Skeleton className="h-8 w-24" />
        ) : state.status === 'error' ? (
          <span className="text-sm text-destructive">Indisponível</span>
        ) : (
          <span className="text-2xl font-semibold tabular-nums">{value}</span>
        )}
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {hint ? <span>{hint}</span> : <span />}
          {href ? (
            <Link
              href={href}
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              Abrir <ArrowRightIcon className="size-3" aria-hidden />
            </Link>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const analyst = useAnalyst();
  const kyc = useLiveQuery(pendingKycSource);
  const credit = useLiveQuery(creditQueueSource);
  const audit = useLiveQuery(auditLogSource);

  const today = toLocalDateKey(new Date().toISOString());
  const todayLogs = audit.data.filter((log) => toLocalDateKey(log.createdAt) === today);
  const creditedToday = todayLogs
    .filter((log) => log.action === 'CREDIT_APPROVED' || log.action === 'KYC_APPROVED')
    .reduce((acc, log) => acc + (log.amount ?? 0), 0);
  const requestedTotal = credit.data.reduce((acc, r) => acc + r.requestedAmount, 0);
  const errors = [kyc, credit, audit].filter((s) => s.status === 'error');

  return (
    <>
      <PageHeader
        title="Visão geral"
        description={`Olá, ${analyst.label}. Acompanhe as filas de análise em tempo real.`}
      />

      {errors.length > 0 ? (
        <Alert variant="destructive" title="Alguns indicadores não puderam ser carregados">
          {errors.map((e) => e.error).join(' ')}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Contas aguardando KYC"
          icon={UserCheckIcon}
          state={kyc}
          value={kyc.data.length}
          href="/kyc"
        />
        <StatCard
          title="Propostas em análise"
          icon={HandCoinsIcon}
          state={credit}
          value={credit.data.length}
          hint={`${formatBRL(requestedTotal)} solicitados`}
          href="/credito"
        />
        <StatCard
          title="Decisões hoje"
          icon={ClipboardCheckIcon}
          state={audit}
          value={todayLogs.length}
          href="/auditoria"
        />
        <StatCard
          title="Volume creditado hoje"
          icon={BanknoteIcon}
          state={audit}
          value={formatBRL(creditedToday)}
          hint="Consignados + bônus de abertura"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Decisões recentes</CardTitle>
          <CardDescription>Últimas ações registradas na trilha de auditoria.</CardDescription>
        </CardHeader>
        <CardContent>
          {audit.status === 'loading' ? (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : audit.data.length === 0 ? (
            <EmptyState title="Nenhuma decisão registrada ainda" />
          ) : (
            <ul className="flex flex-col divide-y">
              {audit.data.slice(0, 6).map((log) => (
                <li key={log.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <AuditActionBadge action={log.action} />
                  <span className="font-medium">{log.accountName}</span>
                  {log.amount !== undefined ? (
                    <span className="text-muted-foreground">{formatBRL(log.amount)}</span>
                  ) : null}
                  <span className="ml-auto text-xs text-muted-foreground">
                    {log.analystLabel} · {formatDateTime(log.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
