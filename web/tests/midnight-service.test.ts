import { describe, expect, it, vi } from 'vitest';
import type { ConnectedAPI } from '@midnightntwrk/dapp-connector-api';
import {
  buildClaimVerifierCompiledContract,
  buildClaimWitnessInputs,
  bytesToHex,
  computeCompactNullifierHex,
  createMidnightProviders,
  hexToBytes32,
  toLkrPaisaUint64,
  validateClaimWitnessBounds,
} from '../src/lib/midnight-service';

describe('midnightService helpers & providers', () => {
  it('scales LKR to Uint64 paisa and enforces witness coverage bounds', () => {
    expect(toLkrPaisaUint64(125.5)).toBe(12550n);
    expect(() => toLkrPaisaUint64(0)).toThrow(/positive/);
    expect(() => toLkrPaisaUint64(-10)).toThrow(/positive/);

    expect(() => validateClaimWitnessBounds(15000, 50000)).not.toThrow();
    expect(() => validateClaimWitnessBounds(50001, 50000)).toThrow(/exceeds remaining policy coverage/);
  });

  it('round-trips Bytes<32> hex with ArrayBuffer backing', () => {
    const hex = 'ab'.repeat(32);
    const bytes = hexToBytes32(`0x${hex}`);
    expect(bytes).toHaveLength(32);
    expect(bytes.buffer instanceof ArrayBuffer).toBe(true);
    expect(bytesToHex(bytes)).toBe(hex);
    expect(() => hexToBytes32('1234')).toThrow(/64-character hex/);
  });

  it('builds deterministic Compact witness inputs and nullifier using compact-runtime persistentHash', async () => {
    const inputs = await buildClaimWitnessInputs({
      claimIdHint: 'CLM-TEST-1',
      patientId: 'PATIENT_001',
      providerId: 'HOSPITAL_001',
      serviceDate: '2026-12-13',
      claimType: 0,
      amountLkr: 12500,
      policyRemainingCoverageLkr: 500000,
      documentHash: 'c'.repeat(64),
      attestationSignature: 'd'.repeat(64),
      walletAddress: 'mn_shield-addr_preprod1test',
    });

    expect(inputs.claimIdBytes).toHaveLength(32);
    expect(inputs.serviceTagBytes).toHaveLength(32);
    expect(inputs.privateState.claimAmount).toBe(1250000n);
    expect(inputs.privateState.policyRemainingCoverage).toBe(50000000n);
    expect(inputs.nullifierHex).toMatch(/^[0-9a-f]{64}$/);
    expect(computeCompactNullifierHex(inputs.privateState.patientSecret, inputs.serviceTagBytes)).toBe(
      inputs.nullifierHex,
    );
  });

  it('constructs CompiledContract and MidnightProviders from a Lace ConnectedAPI', async () => {
    const compiled = buildClaimVerifierCompiledContract('http://localhost:3001/api/contracts/midnight-assets');
    expect(compiled.tag).toBe('claim_verifier');

    const mockConnectedApi = {
      getConfiguration: vi.fn().mockResolvedValue({
        indexerUri: 'https://indexer.preprod.midnight.network/api/v3/graphql',
        indexerWsUri: 'wss://indexer.preprod.midnight.network/api/v3/graphql/ws',
        substrateNodeUri: 'wss://rpc.preprod.midnight.network',
        networkId: 'preprod',
      }),
      getShieldedAddresses: vi.fn().mockResolvedValue({
        shieldedAddress: 'mn_shield-addr_preprod1mock',
        shieldedCoinPublicKey: 'mn_shield-cpk_preprod1mock000000000000000000000000000000000000',
        shieldedEncryptionPublicKey: 'mn_shield-epk_preprod1mock000000000000000000000000000000000000',
      }),
      getProvingProvider: vi.fn().mockResolvedValue({
        check: vi.fn(),
        prove: vi.fn(),
      }),
      balanceUnsealedTransaction: vi.fn(),
      submitTransaction: vi.fn(),
    } as unknown as ConnectedAPI;

    const { providers, networkId, dispose } = await createMidnightProviders(mockConnectedApi, {
      provingMode: 'lace',
      assetsBaseUrl: 'http://localhost:3001/api/contracts/midnight-assets',
    });

    expect(networkId).toBe('preprod');
    expect(providers.config.networkId).toBe('preprod');
    expect(providers.proofProvider).toBeDefined();
    expect(providers.zkConfigProvider).toBeDefined();
    expect(providers.publicDataProvider).toBeDefined();
    expect(providers.privateStateProvider).toBeDefined();
    await dispose();
  });
});
