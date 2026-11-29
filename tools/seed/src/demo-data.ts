import {
  applyTransaction,
  auditLogSchema,
  CONSIGNADO_DEFAULT_MONTHLY_RATE,
  consignadoRequestSchema,
  KYC_APPROVAL_BONUS_CENTS,
  simulateConsignado,
  transactionSchema,
  userAccountSchema,
  type AccountStatus,
  type Address,
  type AuditLog,
  type ConsignadoInstallments,
  type ConsignadoRequest,
  type LoanStatus,
  type Transaction,
  type UserAccount,
} from '@nexpay/shared';

/**
 * Dataset de demonstração. Todos os dados são fictícios: CPFs são válidos apenas
 * matematicamente e os e-mails usam o domínio reservado example.com.
 * IDs determinísticos permitem que o reset remova exatamente o que o seed criou.
 */

export const SEED_UID_PREFIX = 'seed-';

/** Senha padrão das contas de demonstração (sobrescreva com SEED_PASSWORD). */
export const DEFAULT_SEED_PASSWORD = 'NexPayDemo2026';

export interface SeedAnalyst {
  uid: string;
  email: string;
  displayName: string;
}

export interface SeedClient {
  account: UserAccount;
  /** Envia um documento de identificação fictício para o Storage. */
  withDocument: boolean;
}

export interface SeedDocument {
  uid: string;
  objectPath: string;
  contentType: 'application/pdf';
  /** Token de download fixo: a URL gravada na conta é previsível e reprodutível. */
  token: string;
}

export interface DemoDataset {
  analysts: SeedAnalyst[];
  clients: SeedClient[];
  transactions: Transaction[];
  consignadoRequests: ConsignadoRequest[];
  auditLogs: AuditLog[];
  documents: SeedDocument[];
}

export interface DatasetOptions {
  now: Date;
  /** Monta a URL de download do documento (produção ou emulador). */
  documentUrl: (document: SeedDocument) => string;
}

// ───────────────────────────── Auxiliares ─────────────────────────────

/** Gera um CPF matematicamente válido a partir dos 9 primeiros dígitos. */
export function cpfFromBase(base: string): string {
  if (!/^\d{9}$/.test(base)) throw new Error(`Base de CPF inválida: ${base}`);
  const digits = base.split('').map(Number);
  const checkDigit = (values: number[]) => {
    const factor = values.length + 1;
    const sum = values.reduce((acc, value, index) => acc + value * (factor - index), 0);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  digits.push(checkDigit(digits));
  digits.push(checkDigit(digits));
  return digits.join('');
}

function isoDaysAgo(now: Date, days: number, hour = 12, minute = 0): string {
  const date = new Date(now);
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString();
}

const ADDRESSES = {
  paulista: {
    cep: '01310100',
    street: 'Avenida Paulista',
    number: '1578',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  },
  copacabana: {
    cep: '22070011',
    street: 'Avenida Atlântica',
    number: '1702',
    neighborhood: 'Copacabana',
    city: 'Rio de Janeiro',
    state: 'RJ',
  },
  savassi: {
    cep: '30140071',
    street: 'Rua Pernambuco',
    number: '1000',
    neighborhood: 'Savassi',
    city: 'Belo Horizonte',
    state: 'MG',
  },
  centro: {
    cep: '80020310',
    street: 'Rua XV de Novembro',
    number: '700',
    neighborhood: 'Centro',
    city: 'Curitiba',
    state: 'PR',
  },
} satisfies Record<string, Address>;

// ────────────────────────────── Dataset ──────────────────────────────

export function buildDemoDataset({ now, documentUrl }: DatasetOptions): DemoDataset {
  const analysts: SeedAnalyst[] = [
    { uid: 'seed-analista', email: 'analista@example.com', displayName: 'Analista Demo' },
    { uid: 'seed-supervisora', email: 'supervisora@example.com', displayName: 'Supervisora Demo' },
  ];
  const [analyst, supervisor] = analysts as [SeedAnalyst, SeedAnalyst];

  const transactions: Transaction[] = [];
  const consignadoRequests: ConsignadoRequest[] = [];
  const auditLogs: AuditLog[] = [];
  const documents: SeedDocument[] = [];

  const client = (
    key: string,
    data: {
      fullName: string;
      cpfBase: string;
      phone: string;
      address: Address;
      monthlyIncome: number;
      status: AccountStatus;
      createdDaysAgo: number;
      withDocument: boolean;
      rejectionReason?: string;
    },
  ): SeedClient => {
    const uid = `${SEED_UID_PREFIX}${key}`;
    const createdAt = isoDaysAgo(now, data.createdDaysAgo, 13);
    let kycDocumentUrl: string | undefined;
    if (data.withDocument) {
      const document: SeedDocument = {
        uid,
        objectPath: `kyc/${uid}/documento-demo.pdf`,
        contentType: 'application/pdf',
        token: `00000000-0000-4000-8000-${uid
          .replace(/[^a-z0-9]/g, '')
          .padEnd(12, '0')
          .slice(0, 12)}`,
      };
      documents.push(document);
      kycDocumentUrl = documentUrl(document);
    }
    return {
      withDocument: data.withDocument,
      account: {
        uid,
        fullName: data.fullName,
        cpf: cpfFromBase(data.cpfBase),
        email: `${key}@example.com`,
        phone: data.phone,
        address: data.address,
        accountStatus: data.status,
        balance: 0,
        monthlyIncome: data.monthlyIncome,
        createdAt,
        updatedAt: createdAt,
        ...(kycDocumentUrl ? { kycDocumentUrl } : {}),
        ...(data.rejectionReason ? { rejectionReason: data.rejectionReason } : {}),
      },
    };
  };

  /** Aplica os lançamentos em ordem cronológica, validando saldo e vínculos. */
  const post = (seedClient: SeedClient, entries: Transaction[]) => {
    const account = seedClient.account;
    for (const entry of [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      account.balance = applyTransaction(account.balance, entry);
      if (entry.type === 'CONSIGNADO_CREDIT') account.lastCreditTransactionId = entry.id;
      if (entry.type === 'PIX_OUT') account.lastDebitTransactionId = entry.id;
      account.updatedAt = entry.createdAt;
      transactions.push(entry);
    }
  };

  const approveKyc = (seedClient: SeedClient, days: number, by: SeedAnalyst) => {
    const { account } = seedClient;
    const createdAt = isoDaysAgo(now, days, 14, 10);
    post(seedClient, [
      {
        id: `kyc-bonus-${account.uid}`,
        accountId: account.uid,
        type: 'KYC_BONUS',
        amount: KYC_APPROVAL_BONUS_CENTS,
        description: 'Bônus de abertura de conta',
        createdAt,
      },
    ]);
    auditLogs.push({
      id: `kyc-${account.uid}`,
      action: 'KYC_APPROVED',
      targetId: account.uid,
      accountId: account.uid,
      accountName: account.fullName,
      analystId: by.uid,
      analystLabel: by.email,
      amount: KYC_APPROVAL_BONUS_CENTS,
      createdAt,
    });
  };

  const proposal = (
    seedClient: SeedClient,
    id: string,
    requestedAmount: number,
    installments: ConsignadoInstallments,
    days: number,
    decision?: {
      status: Exclude<LoanStatus, 'UNDER_REVIEW'>;
      by: SeedAnalyst;
      notes?: string;
      days: number;
    },
  ) => {
    const { account } = seedClient;
    const simulation = simulateConsignado({
      requestedAmount,
      installments,
      interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
      monthlyIncome: account.monthlyIncome,
    });
    const createdAt = isoDaysAgo(now, days, 16, 20);
    const decidedAt = decision ? isoDaysAgo(now, decision.days, 18, 5) : createdAt;
    const request: ConsignadoRequest = {
      id: `seed-loan-${id}`,
      accountId: account.uid,
      userName: account.fullName,
      userCpf: account.cpf,
      requestedAmount,
      installments,
      monthlyInstallmentAmount: simulation.monthlyInstallmentAmount,
      interestRateMonthly: CONSIGNADO_DEFAULT_MONTHLY_RATE,
      status: decision?.status ?? 'UNDER_REVIEW',
      createdAt,
      updatedAt: decidedAt,
      ...(decision ? { reviewedBy: decision.by.uid } : {}),
      ...(decision?.notes ? { reviewNotes: decision.notes } : {}),
    };
    consignadoRequests.push(request);
    if (!decision) return;

    if (decision.status === 'APPROVED') {
      post(seedClient, [
        {
          id: `consignado-${request.id}`,
          accountId: account.uid,
          type: 'CONSIGNADO_CREDIT',
          amount: requestedAmount,
          description: `Crédito consignado em ${installments}x`,
          createdAt: decidedAt,
        },
      ]);
    }
    auditLogs.push({
      id: `credit-${request.id}`,
      action: decision.status === 'APPROVED' ? 'CREDIT_APPROVED' : 'CREDIT_REJECTED',
      targetId: request.id,
      accountId: account.uid,
      accountName: account.fullName,
      analystId: decision.by.uid,
      analystLabel: decision.by.email,
      ...(decision.status === 'APPROVED' ? { amount: requestedAmount } : {}),
      ...(decision.notes ? { notes: decision.notes } : {}),
      createdAt: decidedAt,
    });
  };

  const pixIn = (
    seedClient: SeedClient,
    id: string,
    amount: number,
    from: string,
    days: number,
  ) => ({
    id: `seed-pix-in-${id}`,
    accountId: seedClient.account.uid,
    type: 'PIX_IN' as const,
    amount,
    description: `Pix recebido de ${from}`,
    counterpartyName: from,
    pixKey: 'pagamentos@example.com',
    createdAt: isoDaysAgo(now, days, 11, 30),
  });

  const pixOut = (
    seedClient: SeedClient,
    id: string,
    amount: number,
    description: string,
    pixKey: string,
    days: number,
  ) => ({
    id: `pix-seed${id}`,
    accountId: seedClient.account.uid,
    type: 'PIX_OUT' as const,
    amount,
    description,
    pixKey,
    createdAt: isoDaysAgo(now, days, 19, 45),
  });

  // Ana: cliente completa — salário via Pix, compras e consignado aprovado.
  const ana = client('ana', {
    fullName: 'Ana Beatriz Souza',
    cpfBase: '123456789',
    phone: '11987650001',
    address: ADDRESSES.paulista,
    monthlyIncome: 650_000,
    status: 'APPROVED',
    createdDaysAgo: 40,
    withDocument: true,
  });
  approveKyc(ana, 39, analyst);
  post(ana, [
    pixIn(ana, 'ana-salario', 450_000, 'Empresa Exemplo Ltda', 30),
    pixOut(ana, 'ana01', 18_990, 'Mercado do bairro', 'mercado@example.com', 28),
    pixOut(ana, 'ana02', 120_000, 'Aluguel', cpfFromBase('987654321'), 25),
    pixIn(ana, 'ana-salario2', 450_000, 'Empresa Exemplo Ltda', 1),
  ]);
  proposal(ana, 'ana-1', 1_200_000, 36, 20, {
    status: 'APPROVED',
    by: analyst,
    notes: 'Margem livre',
    days: 19,
  });
  post(ana, [pixOut(ana, 'ana03', 4_550, 'Farmácia', '+5511912340000', 2)]);

  // Bruno: aprovado, com proposta aguardando a mesa de crédito.
  const bruno = client('bruno', {
    fullName: 'Bruno Carvalho Lima',
    cpfBase: '234567891',
    phone: '21987650002',
    address: ADDRESSES.copacabana,
    monthlyIncome: 420_000,
    status: 'APPROVED',
    createdDaysAgo: 15,
    withDocument: true,
  });
  approveKyc(bruno, 14, supervisor);
  post(bruno, [pixIn(bruno, 'bruno-freela', 95_000, 'Estúdio Exemplo ME', 6)]);
  proposal(bruno, 'bruno-1', 500_000, 36, 1);

  // Gabriela: consignado aprovado consumindo margem + nova proposta acima do limite
  // (o backoffice deve bloquear a aprovação) + proposta reprovada no histórico.
  const gabriela = client('gabriela', {
    fullName: 'Gabriela Ribeiro Dias',
    cpfBase: '345678912',
    phone: '31987650003',
    address: ADDRESSES.savassi,
    monthlyIncome: 300_000,
    status: 'APPROVED',
    createdDaysAgo: 60,
    withDocument: true,
  });
  approveKyc(gabriela, 58, analyst);
  proposal(gabriela, 'gabriela-1', 1_500_000, 48, 50, {
    status: 'APPROVED',
    by: supervisor,
    days: 49,
  });
  proposal(gabriela, 'gabriela-2', 300_000, 12, 10, {
    status: 'REJECTED',
    by: analyst,
    notes: 'Margem consignável já comprometida',
    days: 9,
  });
  // Parcela de 12x cabe nos 35% da renda, mas não na margem que sobrou.
  proposal(gabriela, 'gabriela-3', 800_000, 12, 0);

  // Fila de KYC: dois com documento, um aguardando envio.
  const carla = client('carla', {
    fullName: 'Carla Mendes Rocha',
    cpfBase: '456789123',
    phone: '41987650004',
    address: ADDRESSES.centro,
    monthlyIncome: 380_000,
    status: 'PENDING_KYC',
    createdDaysAgo: 2,
    withDocument: true,
  });
  const diego = client('diego', {
    fullName: 'Diego Alves Pereira',
    cpfBase: '567891234',
    phone: '11987650005',
    address: ADDRESSES.paulista,
    monthlyIncome: 510_000,
    status: 'PENDING_KYC',
    createdDaysAgo: 1,
    withDocument: true,
  });
  const elisa = client('elisa', {
    fullName: 'Elisa Ferreira Gomes',
    cpfBase: '678912345',
    phone: '21987650006',
    address: ADDRESSES.copacabana,
    monthlyIncome: 270_000,
    status: 'PENDING_KYC',
    createdDaysAgo: 0,
    withDocument: false,
  });

  // Fábio: KYC reprovado com motivo registrado na auditoria.
  const fabio = client('fabio', {
    fullName: 'Fábio Nunes Costa',
    cpfBase: '789123456',
    phone: '31987650007',
    address: ADDRESSES.savassi,
    monthlyIncome: 220_000,
    status: 'REJECTED',
    createdDaysAgo: 12,
    withDocument: true,
    rejectionReason: 'Documento ilegível: envie uma foto nítida do RG ou da CNH.',
  });
  auditLogs.push({
    id: `kyc-${fabio.account.uid}`,
    action: 'KYC_REJECTED',
    targetId: fabio.account.uid,
    accountId: fabio.account.uid,
    accountName: fabio.account.fullName,
    analystId: supervisor.uid,
    analystLabel: supervisor.email,
    notes: fabio.account.rejectionReason,
    createdAt: isoDaysAgo(now, 11, 15),
  });
  fabio.account.updatedAt = isoDaysAgo(now, 11, 15);

  const dataset: DemoDataset = {
    analysts,
    clients: [ana, bruno, gabriela, carla, diego, elisa, fabio],
    transactions,
    consignadoRequests,
    auditLogs,
    documents,
  };
  assertDatasetMatchesContract(dataset);
  return dataset;
}

/** Garante que tudo o que será gravado respeita os esquemas de @nexpay/shared. */
export function assertDatasetMatchesContract(dataset: DemoDataset): void {
  for (const { account } of dataset.clients) userAccountSchema.parse(account);
  for (const transaction of dataset.transactions) transactionSchema.parse(transaction);
  for (const request of dataset.consignadoRequests) consignadoRequestSchema.parse(request);
  for (const log of dataset.auditLogs) auditLogSchema.parse(log);
}
