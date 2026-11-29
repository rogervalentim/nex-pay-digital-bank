import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SessionProvider, useSession } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner, LoadingView } from '@/components/ui/feedback';
import { readClientEnv } from '@/lib/env';
import { colors, spacing, typography } from '@/lib/theme';

void SplashScreen.preventAutoHideAsync();

/**
 * Roteamento por estado da sessão (Stack.Protected):
 * - sem sessão, ou cadastro em andamento → (auth)
 * - conta pendente/reprovada no KYC → (onboarding)
 * - conta aprovada → (app)
 */
function RootNavigator() {
  const { session, registering, signOut } = useSession();
  const initializing = session.status === 'initializing';

  useEffect(() => {
    if (!initializing) void SplashScreen.hideAsync();
  }, [initializing]);

  if (initializing) return null;

  const account = session.status === 'signedIn' ? session.account : null;
  if (account?.status === 'loading' && !registering)
    return <LoadingView label="Carregando sua conta" />;
  if (account?.status === 'error') {
    return (
      <View style={styles.centered}>
        <Banner tone="danger" title="Não foi possível carregar sua conta">
          {account.message}
        </Banner>
        <Button title="Sair" variant="secondary" onPress={() => void signOut()} />
      </View>
    );
  }

  const data = account?.status === 'ready' ? account.account : null;
  const showAuth = session.status === 'signedOut' || registering || account?.status === 'missing';

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    >
      <Stack.Protected guard={showAuth}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!showAuth && data !== null && data.accountStatus !== 'APPROVED'}>
        <Stack.Screen name="(onboarding)" />
      </Stack.Protected>
      <Stack.Protected guard={!showAuth && data?.accountStatus === 'APPROVED'}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
    </Stack>
  );
}

function MissingConfig({ missing }: { missing: string[] }) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <View style={styles.centered}>
      <Text style={typography.title}>Firebase não configurado</Text>
      <Text style={typography.body}>
        Defina as variáveis em apps/mobile/.env.local (veja .env.example): {missing.join(', ')}.
      </Text>
    </View>
  );
}

export default function RootLayout() {
  const config = readClientEnv();
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {config.ok ? (
        <SessionProvider>
          <RootNavigator />
        </SessionProvider>
      ) : (
        <MissingConfig missing={config.missing} />
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.lg,
    backgroundColor: colors.background,
  },
});
