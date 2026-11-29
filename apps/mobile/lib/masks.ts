import { onlyDigits } from '@nexpay/shared';

/**
 * Máscaras progressivas de digitação. A validação e a normalização definitivas
 * ficam nos esquemas Zod de @nexpay/shared, que aceitam o valor mascarado.
 */

function applyPattern(digits: string, pattern: string): string {
  let result = '';
  let index = 0;
  for (const char of pattern) {
    if (index >= digits.length) break;
    if (char === '#') {
      result += digits[index];
      index += 1;
    } else {
      result += char;
    }
  }
  return result;
}

export function maskCpfInput(value: string): string {
  return applyPattern(onlyDigits(value).slice(0, 11), '###.###.###-##');
}

export function maskCepInput(value: string): string {
  return applyPattern(onlyDigits(value).slice(0, 8), '#####-###');
}

export function maskPhoneInput(value: string): string {
  const digits = onlyDigits(value).slice(0, 11);
  return applyPattern(digits, digits.length > 10 ? '(##) #####-####' : '(##) ####-####');
}
