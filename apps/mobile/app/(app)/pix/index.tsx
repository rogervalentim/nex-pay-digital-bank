import { zodResolver } from '@hookform/resolvers/zod';
import {
  createPixTransferSchema,
  formatBRL,
  formatPixKey,
  PIX_DESCRIPTION_MAX_LENGTH,
  PIX_KEY_TYPE_LABELS,
  type PixTransferFormData,
  type PixTransferFormInput,
} from '@nexpay/shared';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner, Card, DetailRow } from '@/components/ui/feedback';
import { FormMoneyField, FormTextField } from '@/components/ui/form-fields';
import { Screen } from '@/components/ui/screen';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { spacing, typography } from '@/lib/theme';
import { ownPixKeys, sendPix } from '@/services/transactions';

const EMPTY_FORM: PixTransferFormInput = { pixKey: '', amount: 0, description: '' };

export default function PixScreen() {
  const router = useRouter();
  const account = useAccount();
  const [confirming, setConfirming] = useState<PixTransferFormData | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // As regras de saldo, status e autotransferência vêm de @nexpay/shared.
  const schema = useMemo(
    () =>
      createPixTransferSchema({
        balance: account.balance,
        accountStatus: account.accountStatus,
        ownPixKeys: ownPixKeys(account),
      }),
    [account],
  );

  const { control, handleSubmit, reset } = useForm<
    PixTransferFormInput,
    unknown,
    PixTransferFormData
  >({
    resolver: zodResolver(schema),
    defaultValues: EMPTY_FORM,
  });

  const confirm = async () => {
    if (!confirming) return;
    setSending(true);
    setError(null);
    try {
      const transaction = await sendPix(getFirebase().db, account.uid, confirming);
      reset(EMPTY_FORM);
      setConfirming(null);
      router.push(`/pix/comprovante/${transaction.id}`);
    } catch (err) {
      setError(toUserMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (confirming) {
    const { pixKey, amount, description } = confirming;
    return (
      <Screen
        edges={['bottom']}
        footer={
          <>
            <Button
              title={`Enviar ${formatBRL(amount)}`}
              icon="send"
              loading={sending}
              onPress={() => void confirm()}
            />
            <Button
              title="Voltar e editar"
              variant="ghost"
              disabled={sending}
              onPress={() => setConfirming(null)}
            />
          </>
        }
      >
        <Text style={typography.title}>Confira os dados</Text>
        {error ? (
          <Banner tone="danger" title="Pix não enviado">
            {error}
          </Banner>
        ) : null}
        <Card>
          <View style={styles.amount}>
            <Text style={typography.caption}>Valor</Text>
            <Text style={typography.display}>{formatBRL(amount)}</Text>
          </View>
          <DetailRow label="Tipo de chave" value={PIX_KEY_TYPE_LABELS[pixKey.type]} />
          <DetailRow label="Chave" value={formatPixKey(pixKey)} />
          {description ? <DetailRow label="Mensagem" value={description} /> : null}
          <DetailRow label="Saldo após o envio" value={formatBRL(account.balance - amount)} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      edges={['bottom']}
      footer={<Button title="Continuar" onPress={() => void handleSubmit(setConfirming)()} />}
    >
      <Banner tone="info" title={`Saldo disponível: ${formatBRL(account.balance)}`} />
      <FormTextField
        control={control}
        name="pixKey"
        label="Chave Pix"
        placeholder="CPF, CNPJ, e-mail, +55 celular ou chave aleatória"
        hint="Celular no formato +55DDDNÚMERO."
        autoCapitalize="none"
        autoCorrect={false}
      />
      <FormMoneyField control={control} name="amount" label="Valor" />
      <FormTextField
        control={control}
        name="description"
        label="Mensagem (opcional)"
        maxLength={PIX_DESCRIPTION_MAX_LENGTH}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  amount: { gap: spacing.xs, paddingBottom: spacing.sm },
});
