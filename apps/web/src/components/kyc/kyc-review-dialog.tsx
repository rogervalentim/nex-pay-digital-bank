'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  checkKycApprovable,
  FIREBASE_STORAGE_EMULATOR_ORIGINS,
  FIREBASE_STORAGE_ORIGIN,
  formatBRL,
  formatCEP,
  formatCPF,
  KYC_APPROVAL_BONUS_CENTS,
  kycRejectionSchema,
  parseKycDocumentUrl,
  type KycDocumentRef,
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
import { readClientEnv } from '@/lib/env';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { approveKyc, rejectKyc } from '@/lib/firestore/kyc';
import { formatDateTime } from '@/lib/format';

type KycDocumentState =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'valid'; url: string; ref: KycDocumentRef };

/**
 * A URL do documento é gravada pelo cliente: só é exibida se apontar para o
 * bucket do projeto, na pasta kyc/{uid} do próprio titular.
 */
function resolveKycDocument(account: UserAccount): KycDocumentState {
  const url = account.kycDocumentUrl;
  if (!url) return { status: 'missing' };
  const config = readClientEnv();
  if (!config.ok) return { status: 'invalid' };
  const ref = parseKycDocumentUrl(url, {
    bucket: config.env.firebase.storageBucket,
    uid: account.uid,
    allowedOrigins: config.env.useEmulators
      ? [FIREBASE_STORAGE_ORIGIN, ...FIREBASE_STORAGE_EMULATOR_ORIGINS]
      : [FIREBASE_STORAGE_ORIGIN],
  });
  return ref ? { status: 'valid', url, ref } : { status: 'invalid' };
}

function KycDocumentPreview({ kycDocument }: { kycDocument: KycDocumentState }) {
  if (kycDocument.status !== 'valid') {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-sm text-muted-foreground">
        <FileWarningIcon className="size-6" aria-hidden />
        {kycDocument.status === 'missing'
          ? 'Documento ainda não enviado'
          : 'Endereço do documento não reconhecido — arquivo não exibido'}
      </div>
    );
  }
  const { url, ref } = kycDocument;
  return (
    <div className="flex flex-col gap-2">
      {ref.isPdf ? (
        <iframe
          src={url}
          title="Documento de identificação"
          referrerPolicy="no-referrer"
          className="h-72 w-full rounded-lg border"
        />
      ) : (
        <div className="relative h-72 w-full overflow-hidden rounded-lg border bg-muted">
          <Image
            src={url}
            alt="Documento de identificação enviado pelo cliente"
            fill
            unoptimized
            referrerPolicy="no-referrer"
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
  const kycDocument = resolveKycDocument(account);
  const kycCheck = checkKycApprovable(account);
  const approvable =
    kycCheck.ok && kycDocument.status === 'invalid'
      ? {
          ok: false as const,
          message:
            'O documento enviado não está no armazenamento da NexPay. Reprove ou peça um novo envio.',
        }
      : kycCheck;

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

      <KycDocumentPreview kycDocument={kycDocument} />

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
