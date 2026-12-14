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

  it('serves whitelisted Midnight ZK artifacts and blocks traversal or unexported paths', async () => {
    const bzkirRes = await fetch(`${baseUrl}/api/contracts/midnight-assets/zkir/verifyClaim.bzkir`);
    expect(bzkirRes.status).toBe(200);
    const bytes = new Uint8Array(await bzkirRes.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(100);

    const infoRes = await fetch(`${baseUrl}/api/contracts/midnight-assets/compiler/contract-info.json`);
    expect(infoRes.status).toBe(200);

    const blockedRes = await fetch(`${baseUrl}/api/contracts/midnight-assets/contract/index.js`);
    expect(blockedRes.status).toBe(404);

    const traversalRes = await fetch(`${baseUrl}/api/contracts/midnight-assets/keys/%2e%2e/app.cjs`);
    expect([400, 404]).toContain(traversalRes.status);
  });

  it('registers active Midnight contract and records live midnight-onchain proof receipts', async () => {
    const contractAddress = '0200deadbeef'.padEnd(64, '0');
    const deployTxHash = '11'.repeat(32);

    const deployRes = await fetch(`${baseUrl}/api/contract/deploy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contractAddress,
        txHash: deployTxHash,
        blockHeight: '42001',
        networkId: 'preprod',
        mode: 'midnight-onchain',
      }),
    });
    expect(deployRes.status).toBe(200);

    const activeRes = await fetch(`${baseUrl}/api/contract/active`);
    expect(activeRes.status).toBe(200);
    const activeBody = (await activeRes.json()) as { active: boolean; contractAddress: string; mode: string };
    expect(activeBody.active).toBe(true);
    expect(activeBody.contractAddress).toBe(contractAddress);
    expect(activeBody.mode).toBe('midnight-onchain');

    const commitment = 'cc'.repeat(32);
    const nullifier = 'dd'.repeat(32);
    const midnightTxHash = 'ee'.repeat(32);

    const verifyRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimType: 2,
        amount: '10000',
        serviceDate: '2026-12-10',
        providerId: 'DENTIST_004',
        patientId: 'PATIENT_003',
        contractAddress,
        midnightProof: {
          contractAddress,
          txHash: midnightTxHash,
          blockHeight: '42005',
          commitment,
          nullifier,
          networkId: 'preprod',
        },
      }),
    });
    expect(verifyRes.status).toBe(200);
    const verified = (await verifyRes.json()) as {
      claimId: string;
      proofMode: string;
      verificationHash: string;
      nullifier: string;
      txHash: string;
      midnightContractAddress: string;
      remainingCoverage: number;
    };
    expect(verified.proofMode).toBe('midnight-onchain');
    expect(verified.verificationHash).toBe(commitment);
    expect(verified.nullifier).toBe(nullifier);
    expect(verified.txHash).toBe(midnightTxHash);
    expect(verified.midnightContractAddress).toBe(contractAddress);
    expect(verified.remainingCoverage).toBe(240000);

    // Duplicate claim with same nullifier must be rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimType: 2,
        amount: '10000',
        serviceDate: '2026-12-10',
        providerId: 'DENTIST_004',
        patientId: 'PATIENT_003',
        midnightProof: {
          contractAddress,
          txHash: 'ff'.repeat(32),
          commitment,
          nullifier,
        },
      }),
    });
    expect(dupRes.status).toBe(409);

    const auditRes = await fetch(`${baseUrl}/api/audit`);
    const audit = (await auditRes.json()) as {
      claims: Array<{ claimId: string; proofMode: string; midnightTxHash: string | null }>;
    };
    const recorded = audit.claims.find((c) => c.claimId === verified.claimId);
    expect(recorded?.proofMode).toBe('midnight-onchain');
    expect(recorded?.midnightTxHash).toBe(midnightTxHash);
  });

  it('tracks Cardano Plutus V3 policy UTxOs, escrow locking, escrow settlement, and expired refunds', async () => {
    const policyUtxoRes = await fetch(`${baseUrl}/api/policies/POL-SL-2048/cardano-utxo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txHash: '1a'.repeat(32),
        outputIndex: 0,
        scriptAddress: 'addr_test1wpolicy0000000000000000000000000000000',
        insurerPkh: 'aa'.repeat(28),
        policyHash: '2b'.repeat(32),
        coverageLimitUnits: 50000000,
        remainingCoverageUnits: 48500000,
        active: true,
      }),
    });
    expect(policyUtxoRes.status).toBe(200);

    const escrowCreateRes = await fetch(`${baseUrl}/api/cardano/escrows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txHash: '3c'.repeat(32),
        outputIndex: 0,
        scriptAddress: 'addr_test1wescrow0000000000000000000000000000000',
        providerId: 'PHARMACY_003',
        policyId: 'POL-SL-2048',
        hospitalAddress: 'addr_test1qzeumcx5qn64yc3j3vmgjk4jcg0p66jkcmyagwflcqj2dsu4e3xcww0wvz27w3k5203vmt8jxwsv08exrpnw0ek7k20qrkyn3r',
        insurerAddress: 'addr_test1qinsurer0000000000000000000000000000000',
        insurerPkh: 'aa'.repeat(28),
        hospitalPkh: 'bb'.repeat(28),
        maxPayoutLovelace: 25000000,
        deadlinePosix: Date.now() + 86400_000,
      }),
    });
    expect(escrowCreateRes.status).toBe(201);
    const escrow = (await escrowCreateRes.json()) as { id: string; status: string };
    expect(escrow.status).toBe('LOCKED');

    const lockedListRes = await fetch(`${baseUrl}/api/cardano/escrows?status=LOCKED&providerId=PHARMACY_003`);
    const lockedList = (await lockedListRes.json()) as Array<{ id: string }>;
    expect(lockedList.some((e) => e.id === escrow.id)).toBe(true);

    // Verify a new claim and settle it against the locked escrow + policy UTxO
    const claimRes = await fetch(`${baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        claimType: 1,
        amount: '5000',
        serviceDate: '2026-12-12',
        providerId: 'PHARMACY_003',
        patientId: 'PATIENT_001',
        policyId: 'POL-SL-2048',
      }),
    });
    expect(claimRes.status).toBe(200);
    const verifiedClaim = (await claimRes.json()) as { claimId: string; providerAddress: string };

    const settleTxHash = '4d'.repeat(32);
    const settleRes = await fetch(`${baseUrl}/api/claims/${verifiedClaim.claimId}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txHash: settleTxHash,
        explorerUrl: `https://preprod.cardanoscan.io/transaction/${settleTxHash}`,
        amountAda: 5,
        recipientAddress: verifiedClaim.providerAddress,
        settlementMode: 'plutus-v3-escrow',
        escrowId: escrow.id,
        nextPolicyUtxo: {
          txHash: settleTxHash,
          outputIndex: 1,
          scriptAddress: 'addr_test1wpolicy0000000000000000000000000000000',
          insurerPkh: 'aa'.repeat(28),
          policyHash: '2b'.repeat(32),
          coverageLimitUnits: 50000000,
          remainingCoverageUnits: 48000000,
          active: true,
        },
      }),
    });
    expect(settleRes.status).toBe(200);

    const settledListRes = await fetch(`${baseUrl}/api/cardano/escrows?status=SETTLED`);
    const settledList = (await settledListRes.json()) as Array<{ id: string; settledClaimId: string }>;
    expect(settledList.some((e) => e.id === escrow.id && e.settledClaimId === verifiedClaim.claimId)).toBe(true);

    // Create another escrow and record a refund
    const expRes = await fetch(`${baseUrl}/api/cardano/escrows`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        txHash: '5e'.repeat(32),
        outputIndex: 0,
        scriptAddress: 'addr_test1wescrow0000000000000000000000000000000',
        providerId: 'HOSPITAL_001',
        maxPayoutLovelace: 10000000,
        deadlinePosix: Date.now() - 10000,
      }),
    });
    const expEscrow = (await expRes.json()) as { id: string };
    const refundRes = await fetch(`${baseUrl}/api/cardano/escrows/${expEscrow.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ txHash: '6f'.repeat(32) }),
    });
    expect(refundRes.status).toBe(200);
    expect(((await refundRes.json()) as { status: string }).status).toBe('REFUNDED');
  });
});
