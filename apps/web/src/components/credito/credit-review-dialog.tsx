'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  checkConsignadoApprovable,
  creditApprovalSchema,
  creditRejectionSchema,
  formatBRL,
  formatCPF,
  simulateConsignado,
  type ConsignadoRequest,
  type CreditApproval,
  type CreditApprovalInput,
  type CreditRejection,
  type CreditRejectionInput,
} from '@nexpay/shared';
import { CheckIcon, XIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { MarginPanel } from '@/components/credito/margin-panel';
import { DetailItem } from '@/components/page-header';
import { useAnalyst } from '@/components/providers/auth-provider';
import { AccountStatusBadge, LoanStatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, Skeleton, Spinner } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/input';
import { FieldError, Label } from '@/components/ui/label';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import {
  approveConsignado,
  fetchCreditReviewContext,
  rejectConsignado,
  type CreditReviewContext,
} from '@/lib/firestore/credit';
import { formatDateTime, formatPercent } from '@/lib/format';

type ContextState =
  | { status: 'loading' }
  | { status: 'ready'; context: CreditReviewContext }
  | { status: 'error'; error: string };

/** Carrega renda e margem comprometida do cliente. Remonte com `key` para recarregar. */
function useCreditReviewContext(accountId: string, requestId: string): ContextState {
  const [state, setState] = useState<ContextState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetchCreditReviewContext(getFirebase().db, accountId, requestId)
      .then((context) => !cancelled && setState({ status: 'ready', context }))
      .catch(
        (err: unknown) => !cancelled && setState({ status: 'error', error: toUserMessage(err) }),
      );
    return () => {
      cancelled = true;
    };
  }, [accountId, requestId]);

  return state;
}

function ApproveForm({ request, onDone }: { request: ConsignadoRequest; onDone: () => void }) {
  const analyst = useAnalyst();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreditApprovalInput, unknown, CreditApproval>({
    resolver: zodResolver(creditApprovalSchema),
  });

  const onSubmit = handleSubmit(async ({ reviewNotes }) => {
    try {
      await approveConsignado(getFirebase().db, request.id, analyst, reviewNotes || undefined);
      toast.success(`Crédito de ${formatBRL(request.requestedAmount)} aprovado`, {
        description: `Valor creditado na conta de ${request.userName}.`,
      });
      onDone();
    } catch (err) {
      toast.error('Não foi possível aprovar', { description: toUserMessage(err) });
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2" noValidate>
      <Label htmlFor="approve-notes">Observação (opcional)</Label>
      <Textarea
        id="approve-notes"
        aria-invalid={Boolean(errors.reviewNotes)}
        aria-describedby="approve-notes-error"
        {...register('reviewNotes')}
      />
      <FieldError id="approve-notes-error" message={errors.reviewNotes?.message} />
      <DialogFooter className="mt-2">
        <Button type="submit" variant="success" disabled={isSubmitting}>
          {isSubmitting ? <Spinner label="Aprovando" /> : <CheckIcon aria-hidden />}
          Aprovar e liberar {formatBRL(request.requestedAmount)}
        </Button>
      </DialogFooter>
    </form>
  );
}

function RejectForm({
  request,
  onBack,
  onDone,
}: {
  request: ConsignadoRequest;
  onBack: () => void;
  onDone: () => void;
}) {
  const analyst = useAnalyst();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreditRejectionInput, unknown, CreditRejection>({
    resolver: zodResolver(creditRejectionSchema),
  });

  const onSubmit = handleSubmit(async ({ reviewNotes }) => {
    try {
      await rejectConsignado(getFirebase().db, request.id, reviewNotes, analyst);
      toast.success(`Proposta de ${request.userName} reprovada`);
      onDone();
    } catch (err) {
      toast.error('Não foi possível reprovar', { description: toUserMessage(err) });
    }
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2" noValidate>
      <Label htmlFor="reject-notes">Justificativa da reprovação</Label>
      <Textarea
        id="reject-notes"
        placeholder="Ex: margem comprometida, renda não comprovada…"
        aria-invalid={Boolean(errors.reviewNotes)}
        aria-describedby="reject-notes-error"
        autoFocus
        {...register('reviewNotes')}
      />
      <FieldError id="reject-notes-error" message={errors.reviewNotes?.message} />
      <DialogFooter className="mt-2">
        <Button type="button" variant="ghost" onClick={onBack} disabled={isSubmitting}>
          Voltar
        </Button>
        <Button type="submit" variant="destructive" disabled={isSubmitting}>
          {isSubmitting ? <Spinner label="Reprovando" /> : <XIcon aria-hidden />}
          Confirmar reprovação
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CreditReviewDialog({
  request,
  onDone,
}: {
  request: ConsignadoRequest;
  onDone: () => void;
}) {
  const contextState = useCreditReviewContext(request.accountId, request.id);
  const [mode, setMode] = useState<'review' | 'reject'>('review');

  const ready = contextState.status === 'ready' ? contextState.context : null;
  const simulation = ready
    ? simulateConsignado({
        requestedAmount: request.requestedAmount,
        installments: request.installments,
        interestRateMonthly: request.interestRateMonthly,
        monthlyIncome: ready.account.monthlyIncome,
        committedInstallments: ready.committedInstallments,
      })
    : null;
  const approvable = ready
    ? checkConsignadoApprovable({
        request,
        account: ready.account,
        committedInstallments: ready.committedInstallments,
      })
    : null;

  return (
    <DialogContent className="sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          Proposta de {request.userName} <LoanStatusBadge status={request.status} />
        </DialogTitle>
        <DialogDescription>
          CPF {formatCPF(request.userCpf)} · solicitada em {formatDateTime(request.createdAt)}
        </DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <DetailItem label="Valor solicitado">{formatBRL(request.requestedAmount)}</DetailItem>
        <DetailItem label="Prazo">{request.installments} meses</DetailItem>
        <DetailItem label="Taxa">{formatPercent(request.interestRateMonthly)} a.m.</DetailItem>
        <DetailItem label="Parcela">{formatBRL(request.monthlyInstallmentAmount)}</DetailItem>
        {simulation ? (
          <>
            <DetailItem label="Total a pagar">{formatBRL(simulation.totalPayable)}</DetailItem>
            <DetailItem label="Juros totais">{formatBRL(simulation.totalInterest)}</DetailItem>
            <DetailItem label="Máximo neste prazo">
              {formatBRL(simulation.maxLoanAmount)}
            </DetailItem>
          </>
        ) : null}
        {ready ? (
          <DetailItem label="Situação da conta">
            <AccountStatusBadge status={ready.account.accountStatus} />
          </DetailItem>
        ) : null}
      </dl>

      {contextState.status === 'loading' ? <Skeleton className="h-36 w-full" /> : null}
      {contextState.status === 'error' ? (
        <Alert variant="destructive" title="Não foi possível carregar os dados do cliente">
          {contextState.error}
        </Alert>
      ) : null}

      {ready && simulation ? (
        <MarginPanel
          monthlyIncome={ready.account.monthlyIncome}
          committedInstallments={ready.committedInstallments}
          simulation={simulation}
        />
      ) : null}

      {approvable && !approvable.ok && mode === 'review' ? (
        <Alert variant="warning" title="Aprovação bloqueada pelas regras de crédito">
          {approvable.message}
        </Alert>
      ) : null}

      {mode === 'reject' ? (
        <RejectForm request={request} onBack={() => setMode('review')} onDone={onDone} />
      ) : (
        <>
          {approvable?.ok ? <ApproveForm request={request} onDone={onDone} /> : null}
          <DialogFooter className={approvable?.ok ? '-mt-2' : undefined}>
            <Button variant="outline" onClick={() => setMode('reject')}>
              <XIcon aria-hidden /> Reprovar proposta
            </Button>
          </DialogFooter>
        </>
      )}
    </DialogContent>
  );
}
