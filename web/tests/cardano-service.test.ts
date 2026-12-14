import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { deserializeAddress, serializeData } from '@meshsdk/core';
import {
  buildApplyClaimRedeemer,
  buildClaimEscrowDatum,
  buildDeactivatePolicyRedeemer,
  buildPolicyDatum,
  buildRefundExpiredRedeemer,
  buildSettleClaimRedeemer,
  calculateSettlementAda,
  getScriptHashFromCompiledCode,
  posixMsToPreprodSlot,
  resolveEscrowScriptAddress,
} from '../src/lib/cardano-service';

describe('cardanoService helpers', () => {
  it('scales LKR to clamped testnet tADA payouts', () => {
    expect(calculateSettlementAda(0)).toBe(2);
    expect(calculateSettlementAda(-50)).toBe(2);
    expect(calculateSettlementAda(500)).toBe(1);
    expect(calculateSettlementAda(12500)).toBe(12.5);
    expect(calculateSettlementAda(100000)).toBe(50);
  });

  it('derives Cardano Preprod script addresses matching Aiken plutus.json validator hashes', () => {
    const plutusPath = path.resolve(import.meta.dirname, '..', '..', 'contracts', 'cardano', 'plutus.json');
    const plutus = JSON.parse(fs.readFileSync(plutusPath, 'utf8')) as {
      validators: Array<{ title: string; hash: string; compiledCode: string }>;
    };

    const escrow = plutus.validators.find((v) => v.title === 'claim_escrow.claim_escrow.spend');
    const policy = plutus.validators.find((v) => v.title === 'policy_nft.policy_nft.spend');
    expect(escrow).toBeDefined();
    expect(policy).toBeDefined();

    const escrowAddr = resolveEscrowScriptAddress(escrow!.compiledCode, 0);
    expect(escrowAddr.startsWith('addr_test1')).toBe(true);
    expect(getScriptHashFromCompiledCode(escrow!.compiledCode)).toBe(escrow!.hash);
    expect(deserializeAddress(escrowAddr).scriptHash).toBe(escrow!.hash);

    const policyAddr = resolveEscrowScriptAddress(policy!.compiledCode, 0);
    expect(policyAddr.startsWith('addr_test1')).toBe(true);
    expect(getScriptHashFromCompiledCode(policy!.compiledCode)).toBe(policy!.hash);
    expect(deserializeAddress(policyAddr).scriptHash).toBe(policy!.hash);
  });

  it('serializes Plutus V3 datums, redeemers, and Preprod slots cleanly', () => {
    const pkhA = 'aa'.repeat(28);
    const pkhB = 'bb'.repeat(28);
    const hash32 = '11'.repeat(32);
    const nullifier32 = '22'.repeat(32);

    const escrowDatum = buildClaimEscrowDatum({
      insurerPkh: pkhA,
      hospitalPkh: pkhB,
      policyId: 'POL-SL-2048',
      maxPayoutLovelace: 25_000_000,
      deadlinePosix: 1_800_000_000_000,
    });
    const settleRedeemer = buildSettleClaimRedeemer({
      claimId: 'CLM-001',
      zkProofHashHex: hash32,
      nullifierHex: nullifier32,
      payoutLovelace: 12_500_000,
    });
    const refundRedeemer = buildRefundExpiredRedeemer();

    const policyDatum = buildPolicyDatum({
      insurerPkh: pkhA,
      policyHashHex: hash32,
      coverageLimitUnits: 50_000_000,
      remainingCoverageUnits: 37_500_000,
      active: true,
    });
    const applyRedeemer = buildApplyClaimRedeemer({
      claimAmountUnits: 12_500_000,
      nullifierHex: nullifier32,
    });
    const deactivateRedeemer = buildDeactivatePolicyRedeemer();

    for (const data of [escrowDatum, settleRedeemer, refundRedeemer, policyDatum, applyRedeemer, deactivateRedeemer]) {
      const cbor = serializeData(data, 'Mesh');
      expect(typeof cbor).toBe('string');
      expect(cbor.length).toBeGreaterThan(2);
    }

    const slotNow = posixMsToPreprodSlot(1_750_000_000_000);
    const slotLater = posixMsToPreprodSlot(1_750_003_600_000);
    expect(slotNow).toBeGreaterThan(0);
    expect(slotLater).toBe(slotNow + 3600);
  });
});
