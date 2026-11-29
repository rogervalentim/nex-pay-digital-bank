'use client';

import { formatBRL, maskCPF } from '@nexpay/shared';
import { SearchIcon } from 'lucide-react';
import { useState } from 'react';

import { CreditReviewDialog } from '@/components/credito/credit-review-dialog';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Alert, EmptyState, TableSkeleton } from '@/components/ui/feedback';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useLiveQuery } from '@/hooks/use-live-query';
import { creditQueueSource } from '@/lib/firestore/credit';
import { formatDateTime, formatPercent } from '@/lib/format';

export default function CreditDeskPage() {
  const queue = useLiveQuery(creditQueueSource);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = queue.data.find((r) => r.id === selectedId);
  const totalRequested = queue.data.reduce((acc, r) => acc + r.requestedAmount, 0);

  return (
    <>
      <PageHeader
        title="Mesa de crédito consignado"
        description="Propostas em análise. A aprovação valida a margem de 35% e credita o valor atomicamente."
        actions={
          queue.status === 'ready' ? (
            <div className="flex gap-2">
              <Badge variant="secondary">{queue.data.length} propostas</Badge>
              <Badge variant="outline">{formatBRL(totalRequested)} solicitados</Badge>
            </div>
          ) : null
        }
      />

      {queue.status === 'error' ? (
        <Alert variant="destructive" title="Não foi possível carregar as propostas">
          {queue.error}
        </Alert>
      ) : null}

      <Card className="py-2">
        <CardContent className="px-2">
          {queue.status === 'loading' ? (
            <TableSkeleton />
          ) : queue.data.length === 0 ? (
            <EmptyState
              title="Nenhuma proposta em análise"
              description="Novas propostas enviadas pelo app aparecem aqui em tempo real."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Prazo</TableHead>
                  <TableHead>Parcela</TableHead>
                  <TableHead>Taxa</TableHead>
                  <TableHead>Solicitada</TableHead>
                  <TableHead className="text-right">Ação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.data.map((request) => (
                  <TableRow key={request.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{request.userName}</span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {maskCPF(request.userCpf)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      {formatBRL(request.requestedAmount)}
                    </TableCell>
                    <TableCell>{request.installments}x</TableCell>
                    <TableCell>{formatBRL(request.monthlyInstallmentAmount)}</TableCell>
                    <TableCell>{formatPercent(request.interestRateMonthly)}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(request.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setSelectedId(request.id)}>
                        <SearchIcon aria-hidden /> Analisar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedId(null)}>
        {selected ? (
          <CreditReviewDialog
            key={selected.id}
            request={selected}
            onDone={() => setSelectedId(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
}
