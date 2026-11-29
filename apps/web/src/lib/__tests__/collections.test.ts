import { afterEach, describe, expect, it, jest } from '@jest/globals';
import type { DocumentData, DocumentSnapshot } from 'firebase/firestore';

import {
  DOC_IDS,
  parseAuditLog,
  parseConsignadoRequest,
  parseUser,
} from '@/lib/firestore/collections';
import { auditLog, loanRequest, pendingAccount } from '@/test/fixtures';
import { fakeSnapshot } from '@/test/fake-firestore';

const snap = (path: string, data: DocumentData | undefined) =>
  fakeSnapshot(path, data) as unknown as DocumentSnapshot<DocumentData>;

describe('DOC_IDS', () => {
  it('gera IDs determinísticos usados pelas regras do Firestore', () => {
    expect(DOC_IDS.kycBonusTransaction('u1')).toBe('kyc-bonus-u1');
    expect(DOC_IDS.kycAudit('u1')).toBe('kyc-u1');
    expect(DOC_IDS.consignadoTransaction('r1')).toBe('consignado-r1');
    expect(DOC_IDS.creditAudit('r1')).toBe('credit-r1');
  });
});

describe('parsers de documentos', () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  afterEach(() => {
    warn.mockClear();
  });

  it('valida o usuário e usa o ID do documento como uid', () => {
    const { uid: _uid, ...data } = pendingAccount;
    expect(parseUser(snap('users/user-123', { ...data, uid: 'forjado' }))).toEqual(pendingAccount);
  });

  it('valida proposta e registro de auditoria', () => {
    expect(parseConsignadoRequest(snap('consignado_requests/loan-1', loanRequest))).toEqual(
      loanRequest,
    );
    expect(parseAuditLog(snap('audit_logs/credit-loan-1', auditLog()))).toEqual(auditLog());
  });

  it('descarta documentos fora do contrato com aviso no console', () => {
    expect(parseUser(snap('users/user-123', { ...pendingAccount, balance: 10.5 }))).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      '[firestore] Documento inválido ignorado: users/user-123',
      expect.any(Array),
    );
  });

  it('retorna null para documento inexistente sem avisar', () => {
    expect(parseUser(snap('users/x', undefined))).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});
