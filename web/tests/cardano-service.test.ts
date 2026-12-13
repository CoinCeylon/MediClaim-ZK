import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calculateSettlementAda, resolveEscrowScriptAddress } from '../src/lib/cardano-service';

describe('cardanoService helpers', () => {
  it('scales LKR to clamped testnet tADA payouts', () => {
    expect(calculateSettlementAda(0)).toBe(2);
    expect(calculateSettlementAda(-50)).toBe(2);
    expect(calculateSettlementAda(500)).toBe(1);
    expect(calculateSettlementAda(12500)).toBe(12.5);
    expect(calculateSettlementAda(100000)).toBe(50);
  });

  it('derives a valid Cardano Preprod script address from compiled Aiken plutus.json', () => {
    const plutusPath = path.resolve(__dirname, '..', '..', 'contracts', 'cardano', 'plutus.json');
    const plutus = JSON.parse(fs.readFileSync(plutusPath, 'utf8')) as {
      validators: Array<{ title: string; compiledCode: string }>;
    };
    const escrow = plutus.validators.find((v) => v.title === 'claim_escrow.claim_escrow.spend');
    expect(escrow).toBeDefined();
    const addr = resolveEscrowScriptAddress(escrow!.compiledCode, 0);
    expect(addr.startsWith('addr_test1')).toBe(true);
  });
});
