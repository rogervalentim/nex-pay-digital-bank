import { Stack } from 'expo-router';

import { colors } from '@/lib/theme';

export default function PixLayout() {
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Enviar Pix' }} />
      <Stack.Screen
        name="comprovante/[id]"
        options={{ title: 'Comprovante', headerBackVisible: false, gestureEnabled: false }}
      />
    </Stack>
  );
}
