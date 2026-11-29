import { centsFromDigits, formatBRL } from '@nexpay/shared';
import { Controller, type Control, type FieldPath, type FieldValues } from 'react-hook-form';

import { TextField, type TextFieldProps } from './text-field';

interface FormTextFieldProps<T extends FieldValues, TOut extends FieldValues> extends Omit<
  TextFieldProps,
  'value' | 'onChangeText' | 'error'
> {
  /** Aceita formulários cujo resolver transforma a saída (ex: chave Pix normalizada). */
  control: Control<T, unknown, TOut>;
  name: FieldPath<T>;
  /** Máscara aplicada a cada digitação (ex: CPF, CEP). */
  mask?: (value: string) => string;
}

/** Campo de texto ligado ao React Hook Form; o erro vem do esquema Zod. */
export function FormTextField<T extends FieldValues, TOut extends FieldValues = T>({
  control,
  name,
  mask,
  ...fieldProps
}: FormTextFieldProps<T, TOut>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          {...fieldProps}
          ref={field.ref}
          value={typeof field.value === 'string' ? field.value : ''}
          onChangeText={(text) => field.onChange(mask ? mask(text) : text)}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}

interface FormMoneyFieldProps<T extends FieldValues, TOut extends FieldValues> extends Omit<
  TextFieldProps,
  'value' | 'onChangeText' | 'error' | 'keyboardType'
> {
  control: Control<T, unknown, TOut>;
  name: FieldPath<T>;
}

/**
 * Valor monetário digitado da direita para a esquerda ("caixa registradora"):
 * o formulário recebe sempre centavos inteiros.
 */
export function FormMoneyField<T extends FieldValues, TOut extends FieldValues = T>({
  control,
  name,
  ...fieldProps
}: FormMoneyFieldProps<T, TOut>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <TextField
          {...fieldProps}
          ref={field.ref}
          keyboardType="number-pad"
          value={typeof field.value === 'number' && field.value > 0 ? formatBRL(field.value) : ''}
          placeholder={formatBRL(0)}
          onChangeText={(text) => field.onChange(centsFromDigits(text))}
          onBlur={field.onBlur}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}
