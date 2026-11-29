import Ionicons from '@expo/vector-icons/Ionicons';
import { formatBRL, KYC_APPROVAL_BONUS_CENTS } from '@nexpay/shared';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useAccount, useSession } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner, Card } from '@/components/ui/feedback';
import { Screen } from '@/components/ui/screen';
import { formatDateTime } from '@/lib/format';
import { colors, spacing, typography } from '@/lib/theme';

type Stage = 'document' | 'review' | 'rejected';

function TimelineItem({
  done,
  active,
  title,
  description,
}: {
  done: boolean;
  active: boolean;
  title: string;
  description: string;
}) {
  return (
    <View style={styles.timelineItem}>
      <Ionicons
        name={done ? 'checkmark-circle' : active ? 'ellipse' : 'ellipse-outline'}
        size={22}
        color={done ? colors.success : active ? colors.primary : colors.border}
      />
      <View style={styles.timelineText}>
        <Text style={typography.bodyStrong}>{title}</Text>
        <Text style={typography.caption}>{description}</Text>
      </View>
    </View>
  );
}

/** Acompanhamento do KYC em tempo real (o documento da conta é observado pela sessão). */
export default function OnboardingStatusScreen() {
  const router = useRouter();
  const account = useAccount();
  const { signOut } = useSession();
  const firstName = account.fullName.split(' ')[0] ?? account.fullName;

  const stage: Stage =
    account.accountStatus === 'REJECTED'
      ? 'rejected'
      : account.kycDocumentUrl
        ? 'review'
        : 'document';

  return (
    <Screen
      footer={
        <>
          {stage === 'document' ? (
            <Button
              title="Enviar documento"
              icon="camera"
              onPress={() => router.push('/documento')}
            />
          ) : null}
          <Button title="Sair" variant="ghost" onPress={() => void signOut()} />
        </>
      }
    >
      <View style={styles.header}>
        <Text style={typography.title}>Olá, {firstName}</Text>
        <Text style={typography.caption}>
          Cadastro iniciado em {formatDateTime(account.createdAt)}
        </Text>
      </View>

      {stage === 'rejected' ? (
        <Banner tone="danger" title="Não foi possível aprovar sua conta">
          {account.rejectionReason ?? 'Entre em contato com o atendimento para mais detalhes.'}
        </Banner>
      ) : stage === 'review' ? (
        <Banner tone="warning" title="Documento em análise">
          Avisaremos por aqui assim que a análise for concluída. Esta tela é atualizada
          automaticamente.
        </Banner>
      ) : (
        <Banner tone="info" title="Falta só o documento">
          Envie uma foto do RG ou da CNH (ou o PDF da CNH digital) para concluir a abertura.
        </Banner>
      )}

      <Card>
        <TimelineItem done active={false} title="Dados cadastrais" description="Recebidos" />
        <TimelineItem
          done={stage !== 'document'}
          active={stage === 'document'}
          title="Documento de identificação"
          description={stage === 'document' ? 'Aguardando envio' : 'Enviado'}
        />
        <TimelineItem
          done={false}
          active={stage === 'review'}
          title="Análise da equipe NexPay"
          description={
            stage === 'rejected'
              ? 'Reprovada'
              : stage === 'review'
                ? 'Em andamento'
                : 'Após o envio do documento'
          }
        />
        <TimelineItem
          done={false}
          active={false}
          title="Conta liberada"
          description={`Com bônus de boas-vindas de ${formatBRL(KYC_APPROVAL_BONUS_CENTS)}`}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, paddingTop: spacing.lg },
  timelineItem: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  timelineText: { flex: 1, gap: 2 },
});
