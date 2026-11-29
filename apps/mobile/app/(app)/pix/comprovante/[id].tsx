import Ionicons from '@expo/vector-icons/Ionicons';
import {
  formatBRL,
  formatPixKey,
  parsePixKey,
  PIX_KEY_TYPE_LABELS,
  type Transaction,
} from '@nexpay/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { useAccount } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner, Card, DetailRow, LoadingView } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { formatDateTime } from '@/lib/format';
import { receiptText } from '@/lib/receipt';
import { colors, spacing, typography } from '@/lib/theme';
import { fetchTransaction } from '@/services/transactions';

type State =
  | { status: 'loading' }
  | { status: 'ready'; transaction: Transaction }
  | { status: 'error'; message: string };

export default function PixReceiptScreen() {
  const router = useRouter();
  const account = useAccount();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    fetchTransaction(getFirebase().db, id)
      .then((transaction) => {
        if (!active) return;
        setState(
          transaction && transaction.accountId === account.uid
            ? { status: 'ready', transaction }
            : { status: 'error', message: 'Comprovante não encontrado.' },
        );
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: toUserMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [id, account.uid]);

  const done = () => router.dismissTo('/pix');

  if (state.status === 'loading') return <LoadingView label="Carregando comprovante" />;
  if (state.status === 'error') {
    return (
      <Screen edges={['bottom']} footer={<Button title="Voltar" onPress={done} />}>
        <Banner tone="danger" title={state.message} />
      </Screen>
    );
  }

  const { transaction } = state;
  const key = transaction.pixKey ? parsePixKey(transaction.pixKey) : null;

  return (
    <Screen
      edges={['bottom']}
      footer={
        <>
          <Button
            title="Compartilhar comprovante"
            icon="share-social"
            variant="secondary"
            onPress={() =>
              void Share.share({ message: receiptText(transaction, account.fullName) })
            }
          />
          <Button title="Concluir" onPress={done} />
        </>
      }
    >
      <View style={styles.success}>
        <Ionicons name="checkmark-circle" size={56} color={colors.success} />
        <Text style={typography.title}>Pix enviado</Text>
        <Text style={typography.display}>{formatBRL(transaction.amount)}</Text>
        <Text style={typography.caption}>{formatDateTime(transaction.createdAt)}</Text>
      </View>
      <Card>
        <DetailRow label="De" value={account.fullName} />
        {key ? (
          <>
            <DetailRow label="Tipo de chave" value={PIX_KEY_TYPE_LABELS[key.type]} />
            <DetailRow label="Chave" value={formatPixKey(key, { masked: true })} />
          </>
        ) : null}
        <DetailRow label="Mensagem" value={transaction.description} />
        <DetailRow label="ID da transação" value={transaction.id} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  success: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
});
