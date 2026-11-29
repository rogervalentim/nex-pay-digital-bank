import { useEffect, useEffectEvent } from 'react';
import { BackHandler } from 'react-native';

/**
 * Intercepta o botão "voltar" do Android enquanto a tela está montada.
 * O handler sempre vê o estado mais recente sem reinscrever o listener.
 */
export function useHardwareBack(handler: () => void, enabled = true): void {
  const onBack = useEffectEvent(handler);

  useEffect(() => {
    if (!enabled) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [enabled]);
}
