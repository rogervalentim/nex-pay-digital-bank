/**
 * Constantes de negócio do ecossistema NexPay.
 * Todos os valores monetários estão em CENTAVOS (inteiros).
 */

/** Bônus creditado na aprovação do KYC: R$ 100,00. */
export const KYC_APPROVAL_BONUS_CENTS = 10_000;

/** Margem consignável máxima: 35% da renda mensal declarada. */
export const CONSIGNADO_MAX_MARGIN_PERCENT = 35;

/** Prazos (em meses) aceitos para o crédito consignado. */
export const CONSIGNADO_ALLOWED_INSTALLMENTS = [12, 24, 36, 48, 60, 72] as const;

/** Taxa de juros mensal padrão do simulador (1,8% a.m.). */
export const CONSIGNADO_DEFAULT_MONTHLY_RATE = 0.018;

/** Valor mínimo de contratação de consignado: R$ 500,00. */
export const CONSIGNADO_MIN_AMOUNT_CENTS = 50_000;

/** Tamanho máximo da descrição de uma transferência Pix. */
export const PIX_DESCRIPTION_MAX_LENGTH = 140;

/** Unidades Federativas brasileiras. */
export const BRAZILIAN_STATES = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;
