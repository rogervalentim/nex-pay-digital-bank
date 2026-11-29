# NexPay Digital Banking

Ecossistema bancário digital em monorepo: o **app do cliente** (abertura de conta com KYC, Pix, extrato em tempo real e crédito consignado), o **backoffice** da equipe de compliance e crédito (análise de KYC, mesa de crédito e auditoria) e um **domínio compartilhado** com todas as regras financeiras.

A especificação técnica completa está em [ARCHITECTURE.md](ARCHITECTURE.md).

| Pacote                               | O que é                                                                    | Stack                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [`apps/mobile`](apps/mobile)         | App do cliente                                                             | Expo SDK 58, React Native 0.88, Expo Router                              |
| [`apps/web`](apps/web)               | Backoffice interno                                                         | Next.js 16 (App Router), Tailwind CSS 4, componentes no padrão shadcn/ui |
| [`packages/shared`](packages/shared) | Tipos, esquemas Zod e regras puras (CPF, Pix, Tabela Price, margem de 35%) | TypeScript, Zod 4                                                        |
| [`tools/seed`](tools/seed)           | Seed e reset dos dados de demonstração                                     | Firebase Admin SDK                                                       |

Backend: Firebase Authentication, Cloud Firestore (listeners em tempo real e transações atômicas) e Firebase Storage. As regras de acesso estão em [`firestore.rules`](firestore.rules) e [`storage.rules`](storage.rules).

---

## Como as peças se encaixam

```text
 App (cliente)                 Firestore / Storage                  Backoffice (analista)
 ─────────────                 ───────────────────                  ─────────────────────
 cadastro + documento  ──────▶ users/{uid} PENDING_KYC  ◀────────── fila de KYC (tempo real)
                               kyc/{uid}/documento                   aprova: status + bônus
 status da conta  ◀──────────  users/{uid} APPROVED     ◀──────────  + lançamento + auditoria
 Pix enviado  ───────────────▶ transactions/pix-*  (débito atômico)
 proposta de consignado  ────▶ consignado_requests      ◀──────────  mesa de crédito
 extrato (tempo real)  ◀─────  transactions/consignado-* ◀─────────  aprova: crédito + auditoria
                               audit_logs (imutável)    ──────────▶  auditoria filtrável
```

Toda regra de negócio (validação de CPF e chave Pix, saldo, Tabela Price, margem consignável, elegibilidade para aprovação) existe **uma única vez**, em `@nexpay/shared`, e é usada pelo app, pelo backoffice e pelo seed. Todos os valores monetários são inteiros em centavos.

---

## Pré-requisitos

- **Node.js 24** (veja [`.nvmrc`](.nvmrc); mínimo 22) e npm 10+
- **Java 21** (JDK) para os emuladores de Firestore e Storage
- Para o app: [Expo Go](https://expo.dev/go) no celular, ou um emulador Android / simulador iOS

O Firebase CLI vem como dependência de desenvolvimento (`npx firebase ...`); não precisa instalar globalmente.

## Instalação

```bash
npm install
```

---

## Rodando localmente com o Firebase Emulator Suite

O fluxo local não usa nenhum projeto real: tudo roda nos emuladores, no projeto `demo-nexpay`.

**1. Suba os emuladores** (Auth 9099, Firestore 8080, Storage 9199, interface em http://127.0.0.1:4000):

```bash
npm run emulators
```

**2. Popule os dados de demonstração** (em outro terminal):

```bash
npm run seed -- --demo-access
```

`--demo-access` grava `config/demo { enabled: true }`, que libera o botão **Acesso Demo Rápido** do backoffice. Rodar o seed de novo recria o cenário do zero.

**3. Configure e rode o backoffice.** Crie `apps/web/.env.local`:

```bash
NEXT_PUBLIC_FIREBASE_API_KEY=demo-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-nexpay.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-nexpay
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-nexpay.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=000000000000
NEXT_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:demo
NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true
NEXT_PUBLIC_DEMO_ACCESS_ENABLED=true
```

```bash
npm run dev -w @nexpay/web
```

Acesse http://localhost:3000.

**4. Configure e rode o app.** Crie `apps/mobile/.env.local` com as mesmas variáveis, trocando o prefixo `NEXT_PUBLIC_` por `EXPO_PUBLIC_` (sem a variável de acesso demo) e definindo o host dos emuladores visto pelo aparelho:

```bash
EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true
# 127.0.0.1 no simulador iOS, 10.0.2.2 no emulador Android, IP do computador em aparelho físico
EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2
```

```bash
npm run start -w @nexpay/mobile
```

Os arquivos `.env.example` de cada app documentam todas as variáveis.

---

## Contas de demonstração

Criadas pelo seed. Todas usam a senha **`NexPayDemo2026`** no emulador (em um projeto real, a senha vem da variável `SEED_PASSWORD`). Os dados são fictícios: os CPFs são válidos apenas matematicamente e os e-mails usam o domínio reservado `example.com`.

| Login                                    | Perfil                | Cenário                                                                                                                         |
| ---------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `analista@example.com`                   | Analista (backoffice) | Claim `role: "analyst"`                                                                                                         |
| `supervisora@example.com`                | Analista (backoffice) | Segunda analista, para os filtros da auditoria                                                                                  |
| `ana@example.com`                        | Cliente aprovada      | Extrato completo (bônus, Pix recebidos e enviados) e consignado aprovado                                                        |
| `bruno@example.com`                      | Cliente aprovado      | Proposta de consignado aguardando a mesa de crédito (aprovável)                                                                 |
| `gabriela@example.com`                   | Cliente aprovada      | Consignado ativo + proposta nova acima da margem restante (o backoffice bloqueia a aprovação) + proposta reprovada no histórico |
| `carla@example.com`, `diego@example.com` | KYC pendente          | Documento enviado, na fila de análise                                                                                           |
| `elisa@example.com`                      | KYC pendente          | Ainda sem documento                                                                                                             |
| `fabio@example.com`                      | KYC reprovado         | Motivo registrado na conta e na auditoria                                                                                       |

O **Acesso Demo Rápido** entra no backoffice com uma sessão anônima, sem conta, enquanto `config/demo` estiver habilitado.

---

## Scripts

| Comando                           | O que faz                                                   |
| --------------------------------- | ----------------------------------------------------------- |
| `npm run emulators`               | Sobe o Firebase Emulator Suite com as regras do repositório |
| `npm run seed -- [opções]`        | Recria os dados de demonstração (reset + gravação)          |
| `npm run seed:reset -- [opções]`  | Remove os dados de demonstração                             |
| `npm run dev -w @nexpay/web`      | Backoffice em modo de desenvolvimento                       |
| `npm run start -w @nexpay/mobile` | Servidor do Expo para o app                                 |
| `npm test`                        | Testes de todos os pacotes                                  |
| `npm run test:coverage`           | Testes com relatório de cobertura                           |
| `npm run typecheck`               | TypeScript em todos os pacotes                              |
| `npm run lint`                    | ESLint                                                      |
| `npm run format:check`            | Prettier                                                    |

### Opções do seed

| Opção             | Efeito                                                          |
| ----------------- | --------------------------------------------------------------- |
| `--demo-access`   | Grava `config/demo { enabled: true }`                           |
| `--project <id>`  | Usa um projeto Firebase real em vez dos emuladores              |
| `--confirm <id>`  | Confirmação obrigatória ao usar `--project` (repita o ID)       |
| `--bucket <nome>` | Bucket do Storage (padrão no emulador: `<projeto>.appspot.com`) |

O seed grava nos emuladores por padrão. Com as variáveis `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST` e `FIREBASE_STORAGE_EMULATOR_HOST`, ele usa esses endereços; se só parte delas estiver definida, ele para, para não misturar emulador e produção.

O reset remove **apenas** o que pertence às contas `seed-*`, inclusive o que foi criado durante a demonstração (Pix enviados, propostas, decisões). Contas cadastradas por outras pessoas não são tocadas.

---

## Usando um projeto Firebase de demonstração

1. Crie um projeto **exclusivo para demonstração** e habilite Authentication (e-mail/senha e anônimo), Firestore e Storage.
2. Publique regras e índices:

   ```bash
   npx firebase deploy --project <id> --only firestore:rules,firestore:indexes,storage
   ```

   As regras do Storage consultam o Firestore (`firestore.get`); o Firebase pede para conceder essa permissão na primeira publicação.

3. Popule com credenciais de conta de serviço:

   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=caminho/da/chave.json SEED_PASSWORD='<senha forte>' \
     npm run seed -- --project <id> --confirm <id> --bucket <bucket> --demo-access
   ```

4. Preencha os `.env.local` dos apps com a configuração pública do projeto e `*_USE_FIREBASE_EMULATORS=false`.

> **Atenção:** com `config/demo` habilitado, qualquer pessoa pode obter acesso de analista pelo login anônimo. Use o modo demo apenas em projeto com dados fictícios e desligue-o (apague `config/demo` ou defina `enabled: false`) quando não estiver demonstrando. Analistas reais recebem a claim `role: "analyst"` pelo Admin SDK.

---

## Testes e qualidade

```bash
npm test
```

- **`packages/shared`**: regras financeiras, validadores e esquemas (cobertura de 100% das linhas).
- **`apps/web`**: transações de decisão contra um Firestore em memória, formulários, dialogs e páginas com Testing Library.
- **`apps/mobile`**: serviços (Pix, consignado, cadastro, documento, ViaCEP), sessão e roteamento, e telas com React Native Testing Library.
- **`tools/seed`**: dataset de demonstração conferido contra as regras do domínio, trava de projeto real, seed/reset idempotentes contra um Admin SDK em memória e o PDF gerado.

Cada pacote tem limite mínimo de cobertura configurado no Jest.

## Integração contínua

O workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) roda em todo push na `main` e em pull requests:

1. **Lint, typecheck e testes**: Prettier, ESLint, TypeScript em todos os pacotes e Jest com cobertura (relatórios publicados como artefato).
2. **Build**: build de produção do backoffice e bundle Android do app.
3. **Seed nos emuladores**: sobe Auth, Firestore e Storage com as regras do repositório e executa o seed e o reset completos (o Admin SDK ignora as regras; este job valida o seed, não as permissões).

---

## Segurança

- **Saldo sempre vinculado a um lançamento.** As regras do Firestore só aceitam alteração de saldo que corresponda exatamente a um lançamento novo gravado na mesma transação: bônus de KYC, crédito consignado (backoffice) ou Pix enviado (cliente, sem saldo negativo).
- **Decisões idempotentes e auditadas.** Cada decisão usa IDs determinísticos (`kyc-bonus-{uid}`, `consignado-{id}`, `kyc-{uid}`, `credit-{id}`) e só é aceita junto do registro em `audit_logs`, que é imutável. Lançamentos de Pix usam o prefixo `pix-` e não podem ocupar esses IDs.
- **Documentos de KYC.** Só o titular envia, enquanto a conta está pendente, imagens ou PDF de até 10 MB, sem sobrescrita. O backoffice só exibe URLs do bucket do projeto na pasta do próprio titular.
- **Perfis.** Clientes acessam apenas os próprios dados; analistas precisam da claim `role: "analyst"` (ou do modo demo, quando habilitado).

## Limitações conhecidas

- A margem já comprometida por outros consignados é validada no app e no backoffice, mas não nas regras do Firestore; a garantia definitiva (inclusive contra aprovações simultâneas) exige mover a aprovação para uma Cloud Function.
- O Pix enviado simula uma transferência para fora da NexPay: nenhuma conta é creditada. `PIX_IN` só é criado pelo seed.
- Não há bloqueio de CPF duplicado nem fluxo de reenvio depois de um KYC reprovado.
- As regras do Firestore e do Storage não têm suíte de testes própria. O seed usa o Admin SDK, que ignora as regras: no CI ele confirma que os emuladores carregam as regras e que o cenário de demonstração é gravado, mas não testa as permissões.

## Estrutura

```text
.
├── .github/workflows/ci.yml   # Pipeline de qualidade, build e seed
├── apps/
│   ├── mobile/                # App do cliente (Expo)
│   └── web/                   # Backoffice (Next.js)
├── packages/shared/           # Domínio compartilhado
├── tools/seed/                # Seed e reset de dados de demonstração
├── firebase.json              # Emuladores, regras e índices
├── firestore.rules            # Regras do Firestore
├── firestore.indexes.json     # Índices compostos
└── storage.rules              # Regras do Storage
```

## Convenções

- Commits no padrão [Conventional Commits](https://www.conventionalcommits.org/pt-br/) (`feat`, `fix`, `test`, `docs`, `chore`, ...).
- TypeScript em modo estrito em todos os pacotes; ESLint com regras type-checked e Prettier.
