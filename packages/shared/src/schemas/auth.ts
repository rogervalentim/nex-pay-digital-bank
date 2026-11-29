import { z } from 'zod';

import { emailSchema } from './common';

/** Login por e-mail e senha (backoffice e app). */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(6, 'A senha deve ter no mínimo 6 caracteres').max(128),
});

export type LoginInput = z.input<typeof loginSchema>;
export type LoginData = z.output<typeof loginSchema>;
