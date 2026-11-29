import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { colors } from '@/lib/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName, focusedName: IconName) {
  return function TabIcon({
    color,
    size,
    focused,
  }: {
    color: ColorValue;
    size: number;
    focused: boolean;
  }) {
    return (
      <Ionicons
        name={focused ? focusedName : name}
        color={typeof color === 'string' ? color : undefined}
        size={size}
      />
    );
  };
}

export default function AppTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Início', tabBarIcon: tabIcon('home-outline', 'home') }}
      />
      <Tabs.Screen
        name="pix"
        options={{
          title: 'Pix',
          tabBarIcon: tabIcon('swap-horizontal-outline', 'swap-horizontal'),
        }}
      />
      <Tabs.Screen
        name="consignado"
        options={{ title: 'Crédito', tabBarIcon: tabIcon('cash-outline', 'cash') }}
      />
      <Tabs.Screen
        name="perfil"
        options={{ title: 'Perfil', tabBarIcon: tabIcon('person-outline', 'person') }}
      />
    </Tabs>
  );
}
