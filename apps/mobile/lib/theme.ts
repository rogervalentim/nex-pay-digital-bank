import { StyleSheet, type TextStyle } from 'react-native';

/** Tokens visuais do app. Toda cor e espaçamento vem daqui. */
export const colors = {
  primary: '#0B3B8C',
  primaryPressed: '#082C69',
  primarySoft: '#E7EEFB',
  background: '#F4F6FA',
  surface: '#FFFFFF',
  border: '#DCE1EA',
  text: '#101828',
  textMuted: '#5B6577',
  textOnPrimary: '#FFFFFF',
  success: '#0F7B4C',
  successSoft: '#E4F5EC',
  warning: '#9A5B00',
  warningSoft: '#FFF3DC',
  danger: '#B42318',
  dangerSoft: '#FDECEA',
  credit: '#0F7B4C',
  debit: '#101828',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

const font = (size: number, weight: TextStyle['fontWeight'], lineHeight: number): TextStyle => ({
  fontSize: size,
  fontWeight: weight,
  lineHeight,
  color: colors.text,
});

export const typography = StyleSheet.create({
  display: font(32, '700', 40),
  title: font(22, '700', 28),
  heading: font(17, '600', 24),
  body: font(15, '400', 22),
  bodyStrong: font(15, '600', 22),
  caption: { ...font(13, '400', 18), color: colors.textMuted },
  label: font(14, '600', 20),
});
