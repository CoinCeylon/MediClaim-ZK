import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createApp } = require('../../backend/app.cjs') as {
  createApp: (opts?: { dataFilePath?: string; proofServerUrl?: string }) => {
    listen: (port: number, cb: () => void) => http.Server;
  };
};

describe('MediClaim Express API Bridge', () => {
  let server: http.Server;
  let baseUrl = '';
  let tempDir = '';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mediclaim-test-'));
    const dataFilePath = path.join(tempDir, 'store.json');
    const app = createApp({
      dataFilePath,
      proofServerUrl: 'http://127.0.0.1:59999',
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('reports health with simulated-fallback when proof server is offline', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; proofServer: string };
    expect(body.status).toBe('ok');
    expect(body.proofServer).toBe('simulated-fallback');
  });

  it('completes challenge, verify, session, and logout auth flow', async () => {
    const address = 'mn_shield-addr_preprod1authtest0000000000000000';
    const chRes = await fetch(`${baseUrl}/api/auth/challenge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    });
    expect(chRes.status).toBe(200);
    const ch = (await chRes.json()) as { nonce: string };
    expect(ch.nonce.length).toBeGreaterThan(10);

    const verRes = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address, signature: null }),
    });
    expect(verRes.status).toBe(200);
    const ver = (await verRes.json()) as { session: { token: string; address: string } };
    expect(ver.session.address).toBe(address);

    const sessRes = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Authorization: `Bearer ${ver.session.token}` },
    });
    expect(sessRes.status).toBe(200);

    await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: ver.session.token }),
    });

    const postLogout = await fetch(`${baseUrl}/api/auth/session`, {
      headers: { Authorization: `Bearer ${ver.session.token}` },
    });
    expect(postLogout.status).toBe(401);
  });

  it('verifies claim, deducts policy coverage, blocks duplicate nullifier, records settlement, and redacts audit PII', async () => {
    const walletAddress = 'mn_shield-addr_preprod1patientwallet00000000';
    const docHash = 'a'.repeat(64);
    const claimPayload = {
      claimType: 0,
      amount: '15000',
      serviceDate: '2026-12-01',
      providerId: 'HOSPITAL_001',
      patientId: 'PATIENT_001',
      description: 'Private inpatient diagnosis',
      metadata: 'Confidential discharge summary',
      documentHash: docHash,
      walletAddress,
    };

    const verifyRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(claimPayload),
    });
    expect(verifyRes.status).toBe(200);
    const verified = (await verifyRes.json()) as {
      claimId: string;
      status: string;
      nullifier: string;
      remainingCoverage: number;
      providerAddress: string;
    };
    expect(verified.status).toBe('VERIFIED');
    expect(verified.remainingCoverage).toBe(485000);
    expect(verified.providerAddress.startsWith('addr_test1')).toBe(true);

    // Duplicate claim submission must be blocked with 409
    const dupRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(claimPayload),
    });
    expect(dupRes.status).toBe(409);
    const dupBody = (await dupRes.json()) as { duplicateBlocked: boolean; nullifier: string };
    expect(dupBody.duplicateBlocked).toBe(true);
    expect(dupBody.nullifier).toBe(verified.nullifier);

    // Document integrity check (intact vs tampered)
    const intactRes = await fetch(`${baseUrl}/api/documents/verify-hash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimId: verified.claimId, documentHash: docHash }),
    });
    expect(((await intactRes.json()) as { matches: boolean }).matches).toBe(true);

    const tamperedRes = await fetch(`${baseUrl}/api/documents/verify-hash`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimId: verified.claimId, documentHash: 'b'.repeat(64) }),
    });
    expect(((await tamperedRes.json()) as { matches: boolean }).matches).toBe(false);

    // Settlement persistence
    const settleRes = await fetch(`${baseUrl}/api/claims/${verified.claimId}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txHash: 'deadbeef'.repeat(8),
        explorerUrl: 'https://preprod.cardanoscan.io/transaction/' + 'deadbeef'.repeat(8),
        amountAda: 15,
        recipientAddress: verified.providerAddress,
      }),
    });
    expect(settleRes.status).toBe(200);
    const settled = (await settleRes.json()) as { settlementTxHash: string };
    expect(settled.settlementTxHash).toBe('deadbeef'.repeat(8));

    // Public audit feed must redact diagnosis/patient PII
    const auditRes = await fetch(`${baseUrl}/api/audit`);
    const auditBody = (await auditRes.json()) as { claims: Array<Record<string, unknown>> };
    const serialized = JSON.stringify(auditBody.claims);
    expect(serialized).toContain(verified.claimId);
    expect(serialized).not.toContain('Private inpatient diagnosis');
    expect(serialized).not.toContain('Confidential discharge summary');
    expect(serialized).not.toContain('PATIENT_001');
  });

  it('blocks claims when patient consent is revoked', async () => {
    const revokeRes = await fetch(`${baseUrl}/api/consents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patientId: 'PATIENT_002', providerId: 'CLINIC_002', granted: false }),
    });
    expect(revokeRes.status).toBe(200);

    const claimRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimType: 1,
        amount: '3000',
        serviceDate: '2026-12-05',
        providerId: 'CLINIC_002',
        patientId: 'PATIENT_002',
      }),
    });
    expect(claimRes.status).toBe(403);
    const body = (await claimRes.json()) as { consentRevoked: boolean };
    expect(body.consentRevoked).toBe(true);
  });

  it('serves compiled Cardano Aiken and Midnight Compact blueprints', async () => {
    const res = await fetch(`${baseUrl}/api/contracts/blueprints`);
    expect(res.status).toBe(200);
    const bp = (await res.json()) as {
      cardano: { compiled: boolean; validators: Array<{ title: string; hash: string }> };
      midnight: { compiled: boolean; circuits: string[] };
    };
    expect(bp.cardano.compiled).toBe(true);
    expect(bp.cardano.validators.some((v) => v.title === 'claim_escrow.claim_escrow.spend')).toBe(true);
    expect(bp.cardano.validators.some((v) => v.title === 'policy_nft.policy_nft.spend')).toBe(true);
    expect(bp.midnight.compiled).toBe(true);
    expect(bp.midnight.circuits).toContain('verifyClaim');
  });
});
