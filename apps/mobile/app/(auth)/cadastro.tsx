import { zodResolver } from '@hookform/resolvers/zod';
import {
  newPasswordSchema,
  onboardingAddressSchema,
  onboardingPersonalDataSchema,
  onlyDigits,
  type NewPassword,
  type NewPasswordInput,
  type OnboardingAddress,
  type OnboardingAddressInput,
  type OnboardingPersonalData,
  type OnboardingPersonalDataInput,
} from '@nexpay/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/components/providers/session-provider';
import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/feedback';
import { FormMoneyField, FormTextField } from '@/components/ui/form-fields';
import { Screen } from '@/components/ui/screen';
import { StepIndicator } from '@/components/ui/step-indicator';
import { useHardwareBack } from '@/hooks/use-hardware-back';
import { toUserMessage } from '@/lib/errors';
import { maskCepInput, maskCpfInput, maskPhoneInput } from '@/lib/masks';
import { spacing, typography } from '@/lib/theme';
import { lookupCep } from '@/services/viacep';

const STEPS = ['Dados pessoais', 'Endereço', 'Senha de acesso'] as const;

// ───────────────────────────── Etapa 1 ─────────────────────────────

function PersonalStep({
  initial,
  lockedEmail,
  onNext,
}: {
  initial?: OnboardingPersonalData;
  lockedEmail?: string;
  onNext: (data: OnboardingPersonalData) => void;
}) {
  const { control, handleSubmit } = useForm<
    OnboardingPersonalDataInput,
    unknown,
    OnboardingPersonalData
  >({
    resolver: zodResolver(onboardingPersonalDataSchema),
    defaultValues: initial
      ? { ...initial, cpf: maskCpfInput(initial.cpf), phone: maskPhoneInput(initial.phone) }
      : { fullName: '', cpf: '', email: lockedEmail ?? '', phone: '', monthlyIncome: 0 },
  });

  return (
    <Screen
      edges={['bottom']}
      footer={<Button title="Continuar" onPress={() => void handleSubmit(onNext)()} />}
    >
      <StepIndicator steps={STEPS} current={0} />
      <Text style={typography.title}>Conte um pouco sobre você</Text>
      <FormTextField
        control={control}
        name="fullName"
        label="Nome completo"
        autoComplete="name"
        textContentType="name"
        autoCapitalize="words"
      />
      <FormTextField
        control={control}
        name="cpf"
        label="CPF"
        placeholder="000.000.000-00"
        keyboardType="number-pad"
        mask={maskCpfInput}
      />
      <FormTextField
        control={control}
        name="email"
        label="E-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        editable={!lockedEmail}
        hint={lockedEmail ? 'E-mail da conta já criada.' : undefined}
      />
      <FormTextField
        control={control}
        name="phone"
        label="Celular"
        placeholder="(00) 00000-0000"
        keyboardType="phone-pad"
        autoComplete="tel"
        mask={maskPhoneInput}
      />
      <FormMoneyField
        control={control}
        name="monthlyIncome"
        label="Renda ou benefício mensal"
        hint="Usada para calcular sua margem de crédito consignado."
      />
    </Screen>
  );
}

// ───────────────────────────── Etapa 2 ─────────────────────────────

function AddressStep({
  initial,
  submitLabel,
  submitting,
  onNext,
  onBack,
}: {
  /** Rascunho da etapa (inclusive incompleto), preservado ao voltar e avançar. */
  initial?: OnboardingAddressInput;
  submitLabel: string;
  submitting: boolean;
  onNext: (data: OnboardingAddress) => void;
  onBack: (draft: OnboardingAddressInput) => void;
}) {
  const [lookup, setLookup] = useState<
    { status: 'idle' | 'loading' } | { status: 'error'; message: string }
  >({
    status: 'idle',
  });
  const { control, handleSubmit, setValue, getValues, setFocus } = useForm<
    OnboardingAddressInput,
    unknown,
    OnboardingAddress
  >({
    resolver: zodResolver(onboardingAddressSchema),
    defaultValues: initial ?? { cep: '', street: '', number: '', neighborhood: '', city: '' },
  });

  const searchCep = useCallback(async () => {
    setLookup({ status: 'loading' });
    try {
      const address = await lookupCep(getValues('cep'));
      if (!address) {
        setLookup({
          status: 'error',
          message: 'CEP não encontrado. Preencha o endereço manualmente.',
        });
        return;
      }
      const options = { shouldValidate: true } as const;
      setValue('street', address.street, options);
      setValue('neighborhood', address.neighborhood, options);
      setValue('city', address.city, options);
      setValue('state', address.state, options);
      setLookup({ status: 'idle' });
      setFocus(address.street ? 'number' : 'street');
    } catch (error) {
      setLookup({ status: 'error', message: toUserMessage(error) });
    }
  }, [getValues, setValue, setFocus]);

  // Busca automática ao completar os 8 dígitos (uma vez por CEP digitado).
  const cep = useWatch({ control, name: 'cep' });
  // Ao voltar para esta etapa, o CEP já consultado não é buscado de novo.
  const lastLookup = useRef<string | null>(onlyDigits(initial?.cep ?? '') || null);
  const goBack = () => onBack(getValues());
  useHardwareBack(goBack, !submitting);
  useEffect(() => {
    const digits = onlyDigits(cep);
    if (digits.length === 8 && digits !== lastLookup.current) {
      lastLookup.current = digits;
      void searchCep();
    }
  }, [cep, searchCep]);

  return (
    <Screen
      edges={['bottom']}
      footer={
        <>
          <Button
            title={submitLabel}
            loading={submitting}
            onPress={() => void handleSubmit(onNext)()}
          />
          <Button title="Voltar" variant="ghost" disabled={submitting} onPress={goBack} />
        </>
      }
    >
      <StepIndicator steps={STEPS} current={1} />
      <Text style={typography.title}>Onde você mora?</Text>

      <View style={styles.cepRow}>
        <View style={styles.flex}>
          <FormTextField
            control={control}
            name="cep"
            label="CEP"
            placeholder="00000-000"
            keyboardType="number-pad"
            autoComplete="postal-code"
            mask={maskCepInput}
          />
        </View>
        <View style={styles.cepButton}>
          <Button
            title="Buscar"
            variant="secondary"
            icon="search"
            loading={lookup.status === 'loading'}
            onPress={() => void searchCep()}
          />
        </View>
      </View>
      {lookup.status === 'error' ? <Banner tone="warning" title={lookup.message} /> : null}

      <FormTextField
        control={control}
        name="street"
        label="Logradouro"
        autoComplete="street-address"
      />
      <View style={styles.row}>
        <View style={styles.number}>
          <FormTextField control={control} name="number" label="Número" keyboardType="default" />
        </View>
        <View style={styles.flex}>
          <FormTextField control={control} name="neighborhood" label="Bairro" />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <FormTextField control={control} name="city" label="Cidade" />
        </View>
        <View style={styles.number}>
          <FormTextField
            control={control}
            name="state"
            label="UF"
            autoCapitalize="characters"
            maxLength={2}
            mask={(value) => value.toUpperCase()}
          />
        </View>
      </View>
    </Screen>
  );
}

// ───────────────────────────── Etapa 3 ─────────────────────────────

function PasswordStep({
  submitting,
  onSubmit,
  onBack,
}: {
  submitting: boolean;
  onSubmit: (data: NewPassword) => void;
  onBack: () => void;
}) {
  const { control, handleSubmit } = useForm<NewPasswordInput, unknown, NewPassword>({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });
  useHardwareBack(onBack, !submitting);

  return (
    <Screen
      edges={['bottom']}
      footer={
        <>
          <Button
            title="Criar minha conta"
            loading={submitting}
            onPress={() => void handleSubmit(onSubmit)()}
          />
          <Button title="Voltar" variant="ghost" disabled={submitting} onPress={onBack} />
        </>
      }
    >
      <StepIndicator steps={STEPS} current={2} />
      <Text style={typography.title}>Crie sua senha</Text>
      <Text style={typography.caption}>Mínimo de 8 caracteres, com letras e números.</Text>
      <FormTextField
        control={control}
        name="password"
        label="Senha"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Confirme a senha"
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
    </Screen>
  );
}

// ───────────────────────────── Fluxo ───────────────────────────────

export default function SignUpScreen() {
  const { session, register } = useSession();
  // Cadastro retomado: a conta de autenticação existe, falta o documento users/{uid}.
  const resumingEmail =
    session.status === 'signedIn' ? (session.user.email ?? undefined) : undefined;

  const [step, setStep] = useState(0);
  const [personal, setPersonal] = useState<OnboardingPersonalData>();
  const [address, setAddress] = useState<OnboardingAddress>();
  const [addressDraft, setAddressDraft] = useState<OnboardingAddressInput>();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = async (password?: string, addressData = address) => {
    if (!personal || !addressData) return;
    setSubmitting(true);
    setError(null);
    try {
      await register({ personal, address: addressData, password });
      // O layout raiz leva para o envio do documento assim que a conta é criada.
    } catch (err) {
      setError(toUserMessage(err));
      setSubmitting(false);
    }
  };

  const banner = error ? (
    <View style={styles.errorBanner}>
      <Banner tone="danger" title="Não foi possível criar sua conta">
        {error}
      </Banner>
    </View>
  ) : null;

  if (step === 0) {
    return (
      <PersonalStep
        initial={personal}
        lockedEmail={resumingEmail}
        onNext={(data) => {
          setPersonal(data);
          setStep(1);
        }}
      />
    );
  }

  if (step === 1) {
    return (
      <>
        {banner}
        <AddressStep
          initial={addressDraft}
          submitLabel={resumingEmail ? 'Concluir cadastro' : 'Continuar'}
          submitting={submitting}
          onNext={(data) => {
            setAddress(data);
            setAddressDraft({ ...data, cep: maskCepInput(data.cep) });
            if (resumingEmail) void finish(undefined, data);
            else setStep(2);
          }}
          onBack={(draft) => {
            setAddressDraft(draft);
            setError(null);
            setStep(0);
          }}
        />
      </>
    );
  }

  return (
    <>
      {banner}
      <PasswordStep
        submitting={submitting}
        onSubmit={({ password }) => void finish(password)}
        onBack={() => {
          setError(null);
          setStep(1);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  number: { width: 96 },
  cepRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-end' },
  cepButton: { width: 120 },
  errorBanner: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
});
