/** Tipos de chave Pix definidos pelo Bacen. EVP = chave aleatória (UUID). */
export type PixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'EVP';

export interface ParsedPixKey {
  type: PixKeyType;
  /** Chave normalizada no formato canônico do DICT. */
  value: string;
}
