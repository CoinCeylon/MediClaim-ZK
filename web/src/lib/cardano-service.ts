import { BrowserWallet, Transaction, resolvePlutusScriptAddress } from '@meshsdk/core';

export interface CardanoSettlementResult {
  txHash: string;
  explorerUrl: string;
  amountAda: number;
  recipientAddress: string;
}

export function resolveEscrowScriptAddress(compiledCodeHex: string, networkId: 0 | 1 = 0): string {
  return resolvePlutusScriptAddress({ code: compiledCodeHex, version: 'V3' }, networkId);
}

/**
 * Converts an LKR claim amount into a testnet tADA demo payout (clamped between 1 and 50 tADA).
 */
export function calculateSettlementAda(lkrAmount: number): number {
  if (!Number.isFinite(lkrAmount) || lkrAmount <= 0) return 2;
  const scaled = Number((lkrAmount / 1000).toFixed(2));
  return Math.min(50, Math.max(1, scaled));
}

export const cardanoService = {
  async connectLace() {
    const wallet = await BrowserWallet.enable('lace');
    const address = await wallet.getChangeAddress();
    const balance = await wallet.getLovelace();
    return {
      wallet,
      address,
      adaBalance: (Number(balance) / 1_000_000).toFixed(2),
    };
  },

  async settleClaimOnCardano(
    hospitalAddress: string,
    amountAda: number,
    claimId: string,
    zkProofHash: string,
    nullifier?: string,
  ): Promise<CardanoSettlementResult> {
    const wallet = await BrowserWallet.enable('lace');
    const lovelace = String(Math.floor(amountAda * 1_000_000));

    const metadata: Record<string, unknown> = {
      msg: ['MediClaim ZK Claim Settlement'],
      claimId: claimId.slice(0, 64),
      zkProofHash: zkProofHash.slice(0, 64),
    };
    if (nullifier) {
      metadata.nullifier = nullifier.slice(0, 64);
    }

    const tx = new Transaction({ initiator: wallet })
      .sendLovelace(hospitalAddress, lovelace)
      .setMetadata(674, metadata);

    const unsignedTx = await tx.build();
    const signedTx = await wallet.signTx(unsignedTx);
    const txHash = await wallet.submitTx(signedTx);

    return {
      txHash,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
      amountAda,
      recipientAddress: hospitalAddress,
    };
  },
};
