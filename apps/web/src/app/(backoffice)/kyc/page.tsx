'use client';

import { formatBRL, maskCPF, type UserAccount } from '@nexpay/shared';
import { FileCheckIcon, FileXIcon, SearchIcon } from 'lucide-react';
import { useState } from 'react';

import { KycReviewDialog } from '@/components/kyc/kyc-review-dialog';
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
import { pendingKycSource } from '@/lib/firestore/kyc';
import { formatDateTime } from '@/lib/format';

export default function KycQueuePage() {
  const queue = useLiveQuery(pendingKycSource);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  // Sempre exibe a versão mais recente do documento (listener em tempo real).
  const selected: UserAccount | undefined = queue.data.find((a) => a.uid === selectedUid);

  return (
    <>
      <PageHeader
        title="Abertura de conta (KYC)"
        description="Contas aguardando análise documental, das mais antigas para as mais recentes."
        actions={
          queue.status === 'ready' ? (
            <Badge variant="secondary">{queue.data.length} na fila</Badge>
          ) : null
        }
      />

      {queue.status === 'error' ? (
        <Alert variant="destructive" title="Não foi possível carregar a fila">
          {queue.error}
        </Alert>
      ) : null}

      <Card className="py-2">
        <CardContent className="px-2">
          {queue.status === 'loading' ? (
            <TableSkeleton />
          ) : queue.data.length === 0 ? (
            <EmptyState
              title="Nenhuma conta aguardando análise"
              description="Novos cadastros aparecem aqui automaticamente."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>CPF</TableHead>
                  <TableHead>Renda declarada</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Cadastro</TableHead>
                  <TableHead className="text-right">Ação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {queue.data.map((account) => (
                  <TableRow key={account.uid}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{account.fullName}</span>
                        <span className="text-xs text-muted-foreground">{account.email}</span>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{maskCPF(account.cpf)}</TableCell>
                    <TableCell>{formatBRL(account.monthlyIncome)}</TableCell>
                    <TableCell>
                      {account.kycDocumentUrl ? (
                        <Badge variant="success">
                          <FileCheckIcon aria-hidden /> Enviado
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          <FileXIcon aria-hidden /> Pendente
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(account.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedUid(account.uid)}
                      >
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

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedUid(null)}>
        {selected ? (
          <KycReviewDialog
            key={selected.uid}
            account={selected}
            onDone={() => setSelectedUid(null)}
          />
        ) : null}
      </Dialog>
    </>
  );
}
