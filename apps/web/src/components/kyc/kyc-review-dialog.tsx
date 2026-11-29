'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  checkKycApprovable,
  formatBRL,
  formatCEP,
  formatCPF,
  KYC_APPROVAL_BONUS_CENTS,
  kycRejectionSchema,
  type KycRejection,
  type KycRejectionInput,
  type UserAccount,
} from '@nexpay/shared';
import { CheckIcon, ExternalLinkIcon, FileWarningIcon, XIcon } from 'lucide-react';
import Image from 'next/image';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { DetailItem } from '@/components/page-header';
import { useAnalyst } from '@/components/providers/auth-provider';
import { AccountStatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Textarea } from '@/components/ui/input';
import { FieldError, Label } from '@/components/ui/label';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { approveKyc, rejectKyc } from '@/lib/firestore/kyc';
import { formatDateTime } from '@/lib/format';

function isPdf(url: string): boolean {
  try {
    return new URL(url).pathname.toLowerCase().endsWith('.pdf');
  } catch {
    return false;
  }
}

function KycDocumentPreview({ url }: { url?: string }) {
  if (!url) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground">
        <FileWarningIcon className="size-6" aria-hidden />
        Documento ainda não enviado
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {isPdf(url) ? (
        <iframe
          src={url}
          title="Documento de identificação"
          className="h-72 w-full rounded-lg border"
        />
      ) : (
        <div className="relative h-72 w-full overflow-hidden rounded-lg border bg-muted">
          <Image
            src={url}
            alt="Documento de identificação enviado pelo cliente"
            fill
            unoptimized
            className="object-contain"
          />
        </div>
      )}
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 self-start text-sm text-primary hover:underline"
      >
        Abrir em nova aba <ExternalLinkIcon className="size-3.5" aria-hidden />
      </a>
    </div>
  );
}

export function KycReviewDialog({ account, onDone }: { account: UserAccount; onDone: () => void }) {
  const analyst = useAnalyst();
  const [mode, setMode] = useState<'review' | 'reject'>('review');
  const [approving, setApproving] = useState(false);
  const approvable = checkKycApprovable(account);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<KycRejectionInput, unknown, KycRejection>({
    resolver: zodResolver(kycRejectionSchema),
  });

  const onApprove = async () => {
    setApproving(true);
    try {
      await approveKyc(getFirebase().db, account.uid, analyst);
      toast.success(`Conta de ${account.fullName} aprovada`, {
        description: `Bônus de ${formatBRL(KYC_APPROVAL_BONUS_CENTS)} creditado.`,
      });
      onDone();
    } catch (err) {
      toast.error('Não foi possível aprovar', { description: toUserMessage(err) });
      setApproving(false);
    }
  };

  const onReject = handleSubmit(async ({ rejectionReason }) => {
    try {
      await rejectKyc(getFirebase().db, account.uid, rejectionReason, analyst);
      toast.success(`Conta de ${account.fullName} reprovada`);
      onDone();
    } catch (err) {
      toast.error('Não foi possível reprovar', { description: toUserMessage(err) });
    }
  });

  const busy = approving || isSubmitting;
  const { address } = account;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          {account.fullName} <AccountStatusBadge status={account.accountStatus} />
        </DialogTitle>
        <DialogDescription>Cadastro em {formatDateTime(account.createdAt)}</DialogDescription>
      </DialogHeader>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <DetailItem label="CPF">{formatCPF(account.cpf)}</DetailItem>
        <DetailItem label="E-mail">{account.email}</DetailItem>
        <DetailItem label="Telefone">{account.phone}</DetailItem>
        <DetailItem label="Renda declarada">{formatBRL(account.monthlyIncome)}</DetailItem>
        <DetailItem label="CEP">{formatCEP(address.cep)}</DetailItem>
        <DetailItem label="Cidade/UF">
          {address.city}/{address.state}
        </DetailItem>
        <div className="col-span-2 sm:col-span-3">
          <DetailItem label="Endereço">
            {address.street}, {address.number} — {address.neighborhood}
          </DetailItem>
        </div>
      </dl>

      <KycDocumentPreview url={account.kycDocumentUrl} />

      {!approvable.ok && mode === 'review' ? (
        <Alert variant="warning" title="Aprovação indisponível">
          {approvable.message}
        </Alert>
      ) : null}

      {mode === 'reject' ? (
        <form id="kyc-reject-form" onSubmit={onReject} className="flex flex-col gap-2" noValidate>
          <Label htmlFor="rejectionReason">Motivo da reprovação</Label>
          <Textarea
            id="rejectionReason"
            placeholder="Ex: documento ilegível, dados divergentes do CPF informado…"
            aria-invalid={Boolean(errors.rejectionReason)}
            aria-describedby="rejectionReason-error"
            autoFocus
            {...register('rejectionReason')}
          />
          <FieldError id="rejectionReason-error" message={errors.rejectionReason?.message} />
        </form>
      ) : null}

      <DialogFooter>
        {mode === 'review' ? (
          <>
            <Button variant="outline" onClick={() => setMode('reject')} disabled={busy}>
              <XIcon aria-hidden /> Reprovar
            </Button>
            <Button variant="success" onClick={onApprove} disabled={busy || !approvable.ok}>
              {approving ? <Spinner label="Aprovando" /> : <CheckIcon aria-hidden />}
              Aprovar e creditar {formatBRL(KYC_APPROVAL_BONUS_CENTS)}
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setMode('review')} disabled={busy}>
              Voltar
            </Button>
            <Button type="submit" form="kyc-reject-form" variant="destructive" disabled={busy}>
              {isSubmitting ? <Spinner label="Reprovando" /> : <XIcon aria-hidden />}
              Confirmar reprovação
            </Button>
          </>
        )}
      </DialogFooter>
    </DialogContent>
  );
}
