'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginData, type LoginInput } from '@nexpay/shared';
import { LandmarkIcon, ZapIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';

import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { FieldError, Label } from '@/components/ui/label';
import { toUserMessage } from '@/lib/errors';

export default function LoginPage() {
  const router = useRouter();
  const { state, demoAccessEnabled, signIn, signInDemo } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput, unknown, LoginData>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (state.status === 'authenticated') router.replace('/dashboard');
  }, [state.status, router]);

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(toUserMessage(err));
    }
  });

  const onDemo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      await signInDemo();
    } catch (err) {
      setError(toUserMessage(err));
      setDemoLoading(false);
    }
  };

  const busy = isSubmitting || demoLoading || state.status === 'authenticated';

  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <LandmarkIcon className="size-5" aria-hidden />
          </div>
          <CardTitle className="text-xl">NexPay Backoffice</CardTitle>
          <CardDescription>Acesso restrito às equipes de compliance e crédito.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {error ? <Alert variant="destructive" title={error} /> : null}

          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                aria-invalid={Boolean(errors.email)}
                aria-describedby="email-error"
                {...register('email')}
              />
              <FieldError id="email-error" message={errors.email?.message} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={Boolean(errors.password)}
                aria-describedby="password-error"
                {...register('password')}
              />
              <FieldError id="password-error" message={errors.password?.message} />
            </div>
            <Button type="submit" disabled={busy}>
              {isSubmitting ? <Spinner label="Entrando" /> : null}
              Entrar
            </Button>
          </form>

          {demoAccessEnabled ? (
            <>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                ou
                <span className="h-px flex-1 bg-border" />
              </div>
              <Button variant="outline" onClick={onDemo} disabled={busy}>
                {demoLoading ? <Spinner label="Entrando" /> : <ZapIcon aria-hidden />}
                Acesso Demo Rápido
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Entra como analista de demonstração, sem criar conta.
              </p>
            </>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
