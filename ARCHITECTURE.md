# Technical Specification — NexPay Digital Banking Ecosystem

## 1. Visão Geral

O **NexPay** é um ecossistema financeiro full-stack em arquitetura monorepo projetado para simular o fluxo completo de operações bancárias digitais, conectando a experiência do cliente final à mesa de análise e compliance em tempo real:

1. **Mobile App (`apps/mobile`):** Aplicativo voltado ao cliente para abertura de conta digital (onboarding/KYC), transferências instantâneas via Pix, consulta de extrato em tempo real e simulação/contratação de crédito consignado.
2. **Backoffice Web (`apps/web`):** Portal administrativo interno utilizado pelas equipes de compliance e crédito para análise documental (KYC), aprovação/reprovação de propostas de crédito consignado e auditoria de movimentações.
3. **Shared Domain (`packages/shared`):** Biblioteca interna compartilhada entre Web e Mobile contendo tipagens TypeScript estritas, esquemas de validação Zod, validadores financeiros (CPF, chave Pix) e motor puro de cálculo de juros e margem consignável.

---

## 2. Stack Tecnológica

* **Linguagem:** TypeScript (`strict: true` em todos os workspaces)
* **Gerenciamento de Monorepo:** NPM Workspaces (`apps/mobile`, `apps/web`, `packages/shared`)
* **Mobile:** React Native com Expo (SDK mais recente), Expo Router, NativeWind / StyleSheet tipado, React Hook Form + Zod
* **Web (Backoffice):** Next.js (App Router), React, Tailwind CSS, Shadcn/UI, Lucide Icons, React Hook Form + Zod
* **Backend & Infraestrutura (BaaS):** Firebase Authentication, Cloud Firestore (listeners em tempo real e transações atômicas) e Firebase Storage (armazenamento de documentos KYC)
* **Integrações Externas:** API REST ViaCEP (`https://viacep.com.br/ws/{cep}/json/`) para preenchimento automático de endereço no fluxo de onboarding
* **Qualidade & CI/CD:** Jest, React Testing Library (`@testing-library/react` e `@testing-library/react-native`) e GitHub Actions (`typecheck` + suíte de testes automatizados)

---

## 3. Estrutura do Monorepo

```text
nexpay-ecosystem/
├── .github/
│   └── workflows/
│       └── ci.yml                 # Pipeline de Jest + TypeScript check
├── apps/
│   ├── mobile/                    # App React Native (Expo)
│   │   ├── app/                   # Rotas (auth, onboarding, dashboard, pix, consignado)
│   │   ├── components/            # Componentes UI reutilizáveis e provedor de sessão
│   │   ├── hooks/                 # Listeners em tempo real e preferências do aparelho
│   │   ├── lib/                   # Configuração Firebase, tema, máscaras e formatadores
│   │   ├── services/              # Integração Firebase & ViaCEP REST
│   │   ├── test/                  # Fixtures e Firestore em memória para os testes
│   │   └── __tests__/             # Testes unitários e de integração mobile
│   └── web/                       # Portal Interno Next.js (App Router)
│       ├── src/
│       │   ├── app/               # Rotas (/login, /dashboard, /kyc, /credito, /auditoria)
│       │   ├── components/        # Tabelas, modais de decisão, badges de status
│       │   ├── lib/               # Configuração Firebase Client & helpers
│       │   └── __tests__/         # Testes unitários e de integração web
├── packages/
│   └── shared/                    # Núcleo de domínio compartilhado
│       ├── src/
│       │   ├── types/             # Interfaces UserAccount, Transaction, ConsignadoRequest
│       │   ├── schemas/           # Validações Zod (CPF, CEP, Pix, Proposta)
│       │   ├── domain/            # Regras financeiras puras (Tabela Price, margem, saldo)
│       │   └── __tests__/         # Testes unitários das regras de negócio
├── tools/
│   └── seed/                      # Seed e reset de dados demo (Firebase Admin SDK)
├── package.json                   # Configuração de Workspaces
└── ARCHITECTURE.md                # Especificação técnica do sistema
```

---

## 4. Modelagem de Dados (Cloud Firestore)

> **Decisão Arquitetural:** Todos os valores monetários são armazenados e processados como números inteiros em **centavos** (ex: `150000` = `R$ 1.500,00`) para eliminar imprecisões de aritmética de ponto flutuante.

### Coleção: `users`
```ts
export type AccountStatus = 'PENDING_KYC' | 'APPROVED' | 'REJECTED';

export interface UserAccount {
  uid: string;
  fullName: string;
  cpf: string;
  email: string;
  phone: string;
  address: {
    cep: string;
    street: string;
    number: string;
    neighborhood: string;
    city: string;
    state: string;
  };
  kycDocumentUrl?: string; // URL de download do Storage em kyc/{uid}/{arquivo}
  accountStatus: AccountStatus;
  rejectionReason?: string;
  balance: number; // Em centavos (ex: 150000 = R$ 1.500,00)
  lastCreditTransactionId?: string; // Último lançamento CONSIGNADO_CREDIT aplicado ao saldo
  lastDebitTransactionId?: string; // Último lançamento PIX_OUT debitado do saldo
  monthlyIncome: number; // Renda/benefício declarado em centavos
  createdAt: string;
  updatedAt: string;
}
```

### Coleção: `transactions`
```ts
export type TransactionType = 'PIX_IN' | 'PIX_OUT' | 'CONSIGNADO_CREDIT' | 'KYC_BONUS';

export interface Transaction {
  id: string;
  accountId: string;
  type: TransactionType;
  amount: number; // Em centavos
  description: string;
  pixKey?: string;
  counterpartyName?: string;
  createdAt: string;
}
```

### Coleção: `consignado_requests`
```ts
export type LoanStatus = 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';

export interface ConsignadoRequest {
  id: string;
  accountId: string;
  userName: string;
  userCpf: string;
  requestedAmount: number; // Em centavos
  installments: number; // 12, 24, 36, 48, 60, 72
  monthlyInstallmentAmount: number; // Em centavos
  interestRateMonthly: number; // Ex: 0.018 (1.8% a.m.)
  status: LoanStatus;
  reviewedBy?: string; // Identificador do analista responsável
  reviewNotes?: string;
  createdAt: string;
  updatedAt: string;
}
```

### Coleção: `audit_logs`
Histórico imutável das decisões do backoffice (somente criação; sem edição ou exclusão).
```ts
export type AuditAction = 'KYC_APPROVED' | 'KYC_REJECTED' | 'CREDIT_APPROVED' | 'CREDIT_REJECTED';

export interface AuditLog {
  id: string; // kyc-{uid} ou credit-{requestId}
  action: AuditAction;
  targetId: string; // uid da conta (KYC) ou id da proposta (crédito)
  accountId: string;
  accountName: string;
  analystId: string; // uid do analista autenticado
  analystLabel: string; // E-mail do analista ou "Acesso Demo"
  amount?: number; // Em centavos (bônus ou crédito liberado)
  notes?: string; // Motivo da reprovação ou observação da análise
  createdAt: string;
}
```

### Documento: `config/demo`
```ts
{ enabled: boolean } // Habilita no servidor o "Acesso Demo Rápido" (login anônimo com perfil de analista)
```

### Identificadores determinísticos
Cada decisão grava documentos com IDs fixos, o que impede decisões duplicadas e permite às regras de segurança verificar a transação completa:

| Decisão | Lançamento | Auditoria |
|---|---|---|
| KYC aprovado | `transactions/kyc-bonus-{uid}` (`KYC_BONUS`) | `audit_logs/kyc-{uid}` |
| KYC reprovado | — | `audit_logs/kyc-{uid}` |
| Crédito aprovado | `transactions/consignado-{requestId}` (`CONSIGNADO_CREDIT`) | `audit_logs/credit-{requestId}` |
| Crédito reprovado | — | `audit_logs/credit-{requestId}` |
| Pix enviado (app) | `transactions/pix-{idAleatório}` (`PIX_OUT`) | — |

O prefixo `pix-` é exigido pelas regras: o cliente não consegue ocupar os IDs reservados das decisões do backoffice.

---

## 5. Regras de Negócio & Consistência

1. **Onboarding & KYC:** Contas recém-criadas iniciam com status `PENDING_KYC` e saldo zerado. A aprovação no backoffice libera a conta e credita um bônus inicial de abertura (`R$ 100,00`).
   * A aprovação é atômica: status `APPROVED`, incremento do saldo, lançamento `KYC_BONUS` no extrato e registro em `audit_logs`. A reprovação grava o motivo obrigatório (10 a 500 caracteres) e a auditoria.
   * O documento fica no Storage em `kyc/{uid}/{arquivo}` (imagem JPEG/PNG/WebP ou PDF, até 10 MB), é imutável após o envio e só pode ser enviado enquanto a conta está `PENDING_KYC`. O backoffice só exibe URLs do bucket do projeto na pasta do próprio titular.
2. **Transferências Pix:** Validam formato da chave, valor positivo e disponibilidade de saldo no pacote compartilhado antes da persistência.
   * O envio é uma transação atômica: relê o saldo, revalida a transferência (inclusive o bloqueio de envio para as chaves da própria conta: CPF, e-mail e celular), grava o lançamento `PIX_OUT` e debita o saldo, registrando `lastDebitTransactionId`. As regras do Firestore só aceitam débito igual ao valor de um lançamento novo e saldo final não negativo.
   * O Pix enviado simula uma transferência para fora da NexPay: nenhuma outra conta é creditada. Lançamentos `PIX_IN` não podem ser criados por clientes e são gerados apenas pelo script de seed.
3. **Crédito Consignado & Atomicidade:**
   * A parcela mensal máxima permitida não pode ultrapassar **35% da renda mensal declarada** (margem consignável), calculada via **Tabela Price**.
   * A aprovação de crédito no portal Web executa uma transação atômica (`runTransaction`) no Firestore, garantindo que a atualização do status da proposta (`APPROVED`), o incremento do saldo do cliente (`balance`) e a geração do lançamento no extrato (`CONSIGNADO_CREDIT`) ocorram de forma indivisível.
   * A mesma transação registra a decisão em `audit_logs` e grava `lastCreditTransactionId` na conta. As regras do Firestore só aceitam aumento de saldo que corresponda exatamente a um lançamento novo criado na mesma transação.
   * **Limitação conhecida:** a margem já comprometida é calculada pelo cliente Web antes da transação e não é revalidada pelas regras de segurança. A garantia definitiva (inclusive contra aprovações simultâneas da mesma conta) exige mover a aprovação para uma Cloud Function.
4. **Auditoria:** todo registro de `audit_logs` precisa acompanhar a decisão que descreve (o alvo muda do estado pendente para o estado da ação na mesma transação) e é imutável.
5. **Perfis de acesso ao backoffice:**
   * **Analista:** usuário do Firebase Auth com custom claim `role: "analyst"`, atribuída via Admin SDK.
   * **Acesso Demo Rápido:** login anônimo tratado como analista somente quando `NEXT_PUBLIC_DEMO_ACCESS_ENABLED=true` (botão na tela) **e** `config/demo { enabled: true }` (regras do servidor). Como qualquer pessoa pode criar uma sessão anônima, o modo demo deve ser usado **apenas em um projeto Firebase de demonstração, com dados fictícios**.

---

## 6. Roadmap de Implementação

### Fase 1 — Fundação & Domínio Compartilhado (`packages/shared`)
* Configuração do monorepo (`package.json` raiz, `tsconfig.base.json`, ESLint/Prettier).
* Implementação de tipagens estritas, validador matemático de CPF e formatadores de moeda (centavos $\leftrightarrow$ BRL).
* Motor de cálculo de crédito consignado (margem de 35% e Tabela Price) e validações de transferência Pix.
* Cobertura de testes unitários em `packages/shared/src/__tests__/`.

### Fase 2 — Backoffice Web (`apps/web`)
* Setup Next.js (App Router), TypeScript, Tailwind CSS e Shadcn/UI.
* Integração com Firebase Auth (login de analista + botão **"Acesso Demo Rápido"** para avaliação imediata sem criação de conta).
* **Fila de Abertura de Conta (KYC):** listagem em tempo real (`onSnapshot`) de usuários `PENDING_KYC`, visualização documental e ações de aprovação (com crédito de bônus inicial) ou reprovação com motivo obrigatório.
* **Mesa de Crédito Consignado:** análise das propostas `UNDER_REVIEW` com cálculo de comprometimento de margem e aprovação via `runTransaction` no Firestore.
* **Auditoria & Logs:** tabela filtrável com histórico de decisões dos analistas.
* Testes de componentes e fluxos com Jest e React Testing Library.

### Fase 3 — Aplicativo Mobile (`apps/mobile`)
* Setup Expo, TypeScript e Expo Router.
* **Autenticação & Onboarding:** cadastro multi-etapas com Zod, preenchimento automático de endereço via API REST ViaCEP, upload de documento no Firebase Storage e acompanhamento de status em tempo real.
* **Home & Extrato:** visualização de saldo (com toggle de privacidade) e extrato em tempo real com filtro por tipo de movimentação.
* **Área Pix:** envio de Pix com validação de saldo via `packages/shared` e emissão de comprovante.
* **Crédito Consignado:** simulador interativo integrado ao motor de cálculo compartilhado e acompanhamento de status da proposta.
* Testes unitários e de integração com Jest e React Native Testing Library.

### Fase 4 — CI/CD & Documentação
* Workflow do GitHub Actions (`.github/workflows/ci.yml`) executando `typecheck` e `jest` em todos os workspaces.
* Script de seed e reset de dados demo para demonstrações (inclui a custom claim `role: "analyst"` dos analistas e o documento `config/demo`).
* Documentação operacional completa no `README.md`.
