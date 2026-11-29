import type { Persistence, ReactNativeAsyncStorage } from 'firebase/auth';

/**
 * O Metro resolve `firebase/auth` para o build React Native (condição `react-native`),
 * que exporta `getReactNativePersistence`, mas as tipagens públicas do pacote não a
 * declaram. Esta augmentação expõe a assinatura real do build RN.
 */
declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
