import { z } from 'zod';

import { emailSchema } from './common';

/** Login por e-mail e senha (backoffice e app). */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres').max(128),
});

export type LoginInput = z.input<typeof loginSchema>;
export type LoginData = z.output<typeof loginSchema>;

/** Senha de cadastro: mínimo de 8 caracteres com letras e números, confirmada. */
export const newPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, 'A senha deve ter no mínimo 8 caracteres')
      .max(128, 'Senha muito longa')
      .regex(/[A-Za-z]/, 'Use ao menos uma letra')
      .regex(/\d/, 'Use ao menos um número'),
    confirmPassword: z.string().min(1, 'Confirme a senha'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'As senhas não conferem',
  });

export type NewPasswordInput = z.input<typeof newPasswordSchema>;
export type NewPassword = z.output<typeof newPasswordSchema>;
