import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginData, type LoginInput } from '@nexpay/shared';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { FormTextField } from '@/components/ui/form-fields';
import { Screen } from '@/components/ui/screen';
import { toUserMessage } from '@/lib/errors';
import { colors, spacing, typography } from '@/lib/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { session, signIn } = useSession();
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<LoginInput, unknown, LoginData>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  // Sessão sem documento de conta: cadastro interrompido, retoma no passo de dados.
  if (session.status === 'signedIn') return <Redirect href="/cadastro" />;

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(toUserMessage(err));
    }
  });

  return (
    <Screen
      footer={
        <>
          <Button title="Entrar" onPress={() => void onSubmit()} loading={formState.isSubmitting} />
          <Button
            title="Abrir minha conta"
            variant="ghost"
            onPress={() => router.push('/cadastro')}
            disabled={formState.isSubmitting}
          />
        </>
      }
    >
      <View style={styles.hero}>
        <Text style={styles.brand}>NexPay</Text>
        <Text style={typography.title}>Que bom ter você aqui</Text>
        <Text style={typography.caption}>Entre com o e-mail e a senha da sua conta.</Text>
      </View>

      {error ? <Banner tone="danger" title={error} /> : null}

      <FormTextField
        control={control}
        name="email"
        label="E-mail"
        placeholder="voce@exemplo.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="emailAddress"
      />
      <FormTextField
        control={control}
        name="password"
        label="Senha"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={() => void onSubmit()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.sm, paddingTop: spacing.xxl, paddingBottom: spacing.lg },
  brand: { fontSize: 28, fontWeight: '800', color: colors.primary, marginBottom: spacing.lg },
});
