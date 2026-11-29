import { ACCOUNT_STATUS_LABELS, formatBRL, formatCEP, formatCPF } from '@nexpay/shared';
import { StyleSheet, Text, View } from 'react-native';

import { useAccount, useSession } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Card, DetailRow } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { maskPhoneInput } from '@/lib/masks';
import { spacing, typography } from '@/lib/theme';

export default function ProfileScreen() {
  const account = useAccount();
  const { signOut } = useSession();
  const { address } = account;

  return (
    <Screen edges={['top']}>
      <View style={styles.header}>
        <Text style={typography.title}>{account.fullName}</Text>
        <Text style={typography.caption}>
          Conta {ACCOUNT_STATUS_LABELS[account.accountStatus].toLowerCase()}
        </Text>
      </View>

      <Card>
        <Text style={typography.heading}>Dados pessoais</Text>
        <DetailRow label="CPF" value={formatCPF(account.cpf)} />
        <DetailRow label="E-mail" value={account.email} />
        <DetailRow label="Celular" value={maskPhoneInput(account.phone)} />
        <DetailRow label="Renda declarada" value={formatBRL(account.monthlyIncome)} />
      </Card>

      <Card>
        <Text style={typography.heading}>Endereço</Text>
        <Text style={typography.body}>
          {address.street}, {address.number} — {address.neighborhood}
        </Text>
        <Text style={typography.body}>
          {address.city}/{address.state} · CEP {formatCEP(address.cep)}
        </Text>
      </Card>

      <Card>
        <Text style={typography.heading}>Minhas chaves Pix</Text>
        <Text style={typography.caption}>
          Seu CPF, e-mail e celular identificam esta conta e não podem ser usados como destino de um
          Pix enviado por você.
        </Text>
      </Card>

      <Button
        title="Sair da conta"
        variant="secondary"
        icon="log-out-outline"
        onPress={() => void signOut()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
});
