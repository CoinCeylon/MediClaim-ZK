import {
  applyCborEncoding,
  BlockfrostProvider,
  BrowserWallet,
  deserializeAddress,
  mBool,
  mConStr0,
  mConStr1,
  MeshTxBuilder,
  resolvePlutusScriptAddress,
  resolveScriptHash,
  SLOT_CONFIG_NETWORK,
  stringToHex,
  Transaction,
  unixTimeToEnclosingSlot,
  type Data,
  type UTxO,
} from '@meshsdk/core';
import { sha256Hex } from './crypto-utils';

export interface CardanoSettlementResult {
  txHash: string;
  explorerUrl: string;
  amountAda: number;
  recipientAddress: string;
  settlementMode?: 'plutus-v3-escrow' | 'direct-transfer';
  escrowId?: string;
  nextPolicyUtxo?: {
    txHash: string;
    outputIndex: number;
    scriptAddress: string;
    insurerPkh: string;
    policyHash: string;
    coverageLimitUnits: number;
    remainingCoverageUnits: number;
    active: boolean;
  };
}

export interface CardanoPolicyLockResult {
  txHash: string;
  outputIndex: number;
  explorerUrl: string;
  scriptAddress: string;
  insurerPkh: string;
  policyHash: string;
  coverageLimitUnits: number;
  remainingCoverageUnits: number;
  active: boolean;
}

export interface CardanoEscrowLockResult {
  txHash: string;
  outputIndex: number;
  explorerUrl: string;
  scriptAddress: string;
  insurerAddress: string;
  hospitalAddress: string;
  insurerPkh: string;
  hospitalPkh: string;
  maxPayoutLovelace: number;
  deadlinePosix: number;
}

export interface LockedEscrowInput {
  id: string;
  txHash: string;
  outputIndex: number;
  scriptAddress: string;
  policyId?: string | null;
  insurerPkh: string;
  hospitalPkh: string;
  hospitalAddress: string;
  maxPayoutLovelace: number;
  deadlinePosix: number;
}

export interface LockedPolicyUtxoInput {
  txHash: string;
  outputIndex: number;
  scriptAddress: string;
  insurerPkh: string;
  policyHash: string;
  coverageLimitUnits: number;
  remainingCoverageUnits: number;
  active: boolean;
}

function readEnv(key: string): string | undefined {
  const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return metaEnv?.[key] || (typeof process !== 'undefined' ? process.env?.[key] : undefined);
}

export function getBlockfrostApiKey(): string {
  return (readEnv('VITE_BLOCKFROST_API_KEY') || '').trim();
}

export function hasBlockfrostConfigured(): boolean {
  return getBlockfrostApiKey().length > 0;
}

export function normalizePlutusV3Cbor(compiledCodeHex: string): string {
  return applyCborEncoding(compiledCodeHex.trim());
}

export function getScriptHashFromCompiledCode(compiledCodeHex: string): string {
  return resolveScriptHash(normalizePlutusV3Cbor(compiledCodeHex), 'V3');
}

export function resolveEscrowScriptAddress(compiledCodeHex: string, networkId: 0 | 1 = 0): string {
  return resolvePlutusScriptAddress({ code: normalizePlutusV3Cbor(compiledCodeHex), version: 'V3' }, networkId);
}

export function cleanBytes32Hex(hex: string, label = 'Bytes32'): string {
  const clean = hex.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean) || /^0{64}$/.test(clean)) {
    throw new Error(`${label} must be a non-zero 64-character hex string.`);
  }
  return clean;
}

export function posixMsToPreprodSlot(posixMs: number): number {
  return unixTimeToEnclosingSlot(posixMs, SLOT_CONFIG_NETWORK.preprod);
}

export function buildClaimEscrowDatum(params: {
  insurerPkh: string;
  hospitalPkh: string;
  policyId: string;
  maxPayoutLovelace: number;
  deadlinePosix: number;
}): Data {
  return mConStr0([
    params.insurerPkh,
    params.hospitalPkh,
    stringToHex(params.policyId),
    Math.round(params.maxPayoutLovelace),
    Math.round(params.deadlinePosix),
  ]);
}

export function buildSettleClaimRedeemer(params: {
  claimId: string;
  zkProofHashHex: string;
  nullifierHex: string;
  payoutLovelace: number;
}): Data {
  return mConStr0([
    stringToHex(params.claimId),
    cleanBytes32Hex(params.zkProofHashHex, 'zkProofHash'),
    cleanBytes32Hex(params.nullifierHex, 'nullifier'),
    Math.round(params.payoutLovelace),
  ]);
}

export function buildRefundExpiredRedeemer(): Data {
  return mConStr1([]);
}

export function buildPolicyDatum(params: {
  insurerPkh: string;
  policyHashHex: string;
  coverageLimitUnits: number;
  remainingCoverageUnits: number;
  active: boolean;
}): Data {
  return mConStr0([
    params.insurerPkh,
    cleanBytes32Hex(params.policyHashHex, 'policyHash'),
    Math.round(params.coverageLimitUnits),
    Math.round(params.remainingCoverageUnits),
    mBool(params.active),
  ]);
}

export function buildApplyClaimRedeemer(params: { claimAmountUnits: number; nullifierHex: string }): Data {
  return mConStr0([Math.round(params.claimAmountUnits), cleanBytes32Hex(params.nullifierHex, 'nullifier')]);
}

export function buildDeactivatePolicyRedeemer(): Data {
  return mConStr1([]);
}

/**
 * Converts an LKR claim amount into a testnet tADA demo payout (clamped between 1 and 50 tADA).
 */
export function calculateSettlementAda(lkrAmount: number): number {
  if (!Number.isFinite(lkrAmount) || lkrAmount <= 0) return 2;
  const scaled = Number((lkrAmount / 1000).toFixed(2));
  return Math.min(50, Math.max(1, scaled));
}

function createPreprodBuilder(): { provider: BlockfrostProvider; txBuilder: MeshTxBuilder } {
  const apiKey = getBlockfrostApiKey();
  if (!apiKey) {
    throw new Error('VITE_BLOCKFROST_API_KEY is required for Cardano Plutus V3 script transactions.');
  }
  const provider = new BlockfrostProvider(apiKey);
  const txBuilder = new MeshTxBuilder({
    fetcher: provider,
    evaluator: provider,
    network: 'preprod',
  });
  return { provider, txBuilder };
}

async function resolveCollateralUtxo(wallet: BrowserWallet, utxos: UTxO[]): Promise<UTxO> {
  const collateral = await wallet.getCollateral().catch(() => []);
  if (collateral && collateral.length > 0) {
    return collateral[0];
  }
  const pureAda = utxos.find(
    (u) =>
      u.output.amount.length === 1 &&
      u.output.amount[0].unit === 'lovelace' &&
      Number(u.output.amount[0].quantity) >= 5_000_000,
  );
  if (!pureAda) {
    throw new Error('No collateral UTxO found. Please enable collateral (>= 5 tADA) in your Lace Preprod wallet.');
  }
  return pureAda;
}

async function fetchSingleUtxoOrThrow(provider: BlockfrostProvider, txHash: string, outputIndex: number, label: string): Promise<UTxO> {
  const utxos = await provider.fetchUTxOs(txHash, outputIndex);
  if (!utxos || utxos.length === 0) {
    throw new Error(
      `${label} UTxO (${txHash.slice(0, 12)}…#${outputIndex}) is not yet indexed or has already been spent on Cardano Preprod.`,
    );
  }
  return utxos[0];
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

  async lockPolicyOnCardano(params: {
    policyCompiledCode: string;
    policyId: string;
    coverageLimitLkr: number;
    remainingCoverageLkr: number;
  }): Promise<CardanoPolicyLockResult> {
    const { provider, txBuilder } = createPreprodBuilder();
    const wallet = await BrowserWallet.enable('lace');
    const changeAddress = await wallet.getChangeAddress();
    const utxos = await wallet.getUtxos();
    const insurerPkh = deserializeAddress(changeAddress).pubKeyHash;
    if (!insurerPkh) {
      throw new Error('Could not resolve insurer payment key hash from Lace address.');
    }

    const scriptAddress = resolveEscrowScriptAddress(params.policyCompiledCode, 0);
    const policyHash = await sha256Hex(params.policyId);
    const coverageLimitUnits = Math.round(params.coverageLimitLkr * 100);
    const remainingCoverageUnits = Math.round(params.remainingCoverageLkr * 100);

    const datum = buildPolicyDatum({
      insurerPkh,
      policyHashHex: policyHash,
      coverageLimitUnits,
      remainingCoverageUnits,
      active: true,
    });

    const unsignedTx = await txBuilder
      .txOut(scriptAddress, [{ unit: 'lovelace', quantity: '2000000' }])
      .txOutInlineDatumValue(datum, 'Mesh')
      .changeAddress(changeAddress)
      .selectUtxosFrom(utxos)
      .complete();

    const signedTx = await wallet.signTx(unsignedTx);
    const txHash = await wallet.submitTx(signedTx);
    void provider;

    return {
      txHash,
      outputIndex: 0,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
      scriptAddress,
      insurerPkh,
      policyHash,
      coverageLimitUnits,
      remainingCoverageUnits,
      active: true,
    };
  },

  async lockEscrowOnCardano(params: {
    escrowCompiledCode: string;
    hospitalAddress: string;
    policyId: string;
    maxPayoutAda: number;
    deadlineHours: number;
  }): Promise<CardanoEscrowLockResult> {
    const { provider, txBuilder } = createPreprodBuilder();
    const wallet = await BrowserWallet.enable('lace');
    const insurerAddress = await wallet.getChangeAddress();
    const utxos = await wallet.getUtxos();

    const insurerPkh = deserializeAddress(insurerAddress).pubKeyHash;
    const hospitalPkh = deserializeAddress(params.hospitalAddress).pubKeyHash;
    if (!insurerPkh || !hospitalPkh) {
      throw new Error('Both insurer and hospital Cardano addresses must have valid payment key hashes.');
    }

    const scriptAddress = resolveEscrowScriptAddress(params.escrowCompiledCode, 0);
    const maxPayoutLovelace = Math.round(params.maxPayoutAda * 1_000_000);
    const deadlinePosix = Date.now() + Math.max(1, params.deadlineHours) * 60 * 60 * 1000;

    const datum = buildClaimEscrowDatum({
      insurerPkh,
      hospitalPkh,
      policyId: params.policyId,
      maxPayoutLovelace,
      deadlinePosix,
    });

    const unsignedTx = await txBuilder
      .txOut(scriptAddress, [{ unit: 'lovelace', quantity: String(maxPayoutLovelace) }])
      .txOutInlineDatumValue(datum, 'Mesh')
      .changeAddress(insurerAddress)
      .selectUtxosFrom(utxos)
      .complete();

    const signedTx = await wallet.signTx(unsignedTx);
    const txHash = await wallet.submitTx(signedTx);
    void provider;

    return {
      txHash,
      outputIndex: 0,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
      scriptAddress,
      insurerAddress,
      hospitalAddress: params.hospitalAddress,
      insurerPkh,
      hospitalPkh,
      maxPayoutLovelace,
      deadlinePosix,
    };
  },

  async settleEscrowOnCardano(params: {
    escrowCompiledCode: string;
    policyCompiledCode?: string;
    escrowUtxo: LockedEscrowInput;
    policyUtxo?: LockedPolicyUtxoInput | null;
    amountAda: number;
    claimAmountLkr: number;
    claimId: string;
    zkProofHash: string;
    nullifier: string;
    hospitalAddress: string;
  }): Promise<CardanoSettlementResult> {
    const { provider, txBuilder } = createPreprodBuilder();
    const wallet = await BrowserWallet.enable('lace');
    const changeAddress = await wallet.getChangeAddress();
    const walletUtxos = await wallet.getUtxos();
    const collateral = await resolveCollateralUtxo(wallet, walletUtxos);

    const payoutLovelace = Math.round(params.amountAda * 1_000_000);
    if (payoutLovelace <= 0 || payoutLovelace > params.escrowUtxo.maxPayoutLovelace) {
      throw new Error(
        `Payout (${params.amountAda} tADA) exceeds locked escrow cap (${(params.escrowUtxo.maxPayoutLovelace / 1_000_000).toFixed(2)} tADA).`,
      );
    }

    const nowMs = Date.now();
    if (nowMs + 120_000 >= params.escrowUtxo.deadlinePosix) {
      throw new Error('Escrow deadline has expired or is within 2 minutes; refund or lock a new escrow UTxO.');
    }

    const escrowScriptCbor = normalizePlutusV3Cbor(params.escrowCompiledCode);
    const escrowOnChainUtxo = await fetchSingleUtxoOrThrow(
      provider,
      params.escrowUtxo.txHash,
      params.escrowUtxo.outputIndex,
      'Escrow',
    );

    const escrowRedeemer = buildSettleClaimRedeemer({
      claimId: params.claimId,
      zkProofHashHex: params.zkProofHash,
      nullifierHex: params.nullifier,
      payoutLovelace,
    });

    // Output 0: hospital payout (keeps continuing policy output index deterministic at 1 when included)
    txBuilder
      .spendingPlutusScriptV3()
      .txIn(
        escrowOnChainUtxo.input.txHash,
        escrowOnChainUtxo.input.outputIndex,
        escrowOnChainUtxo.output.amount,
        escrowOnChainUtxo.output.address,
      )
      .txInInlineDatumPresent()
      .txInRedeemerValue(escrowRedeemer, 'Mesh')
      .txInScript(escrowScriptCbor)
      .txOut(params.hospitalAddress, [{ unit: 'lovelace', quantity: String(payoutLovelace) }]);

    let nextPolicyUtxo: CardanoSettlementResult['nextPolicyUtxo'];
    const claimAmountUnits = Math.round(params.claimAmountLkr * 100);

    if (
      params.policyUtxo &&
      params.policyCompiledCode &&
      params.policyUtxo.active &&
      claimAmountUnits > 0 &&
      claimAmountUnits <= params.policyUtxo.remainingCoverageUnits
    ) {
      const policyScriptCbor = normalizePlutusV3Cbor(params.policyCompiledCode);
      const policyOnChainUtxo = await fetchSingleUtxoOrThrow(
        provider,
        params.policyUtxo.txHash,
        params.policyUtxo.outputIndex,
        'Policy',
      );
      const nextRemaining = params.policyUtxo.remainingCoverageUnits - claimAmountUnits;
      const nextPolicyDatum = buildPolicyDatum({
        insurerPkh: params.policyUtxo.insurerPkh,
        policyHashHex: params.policyUtxo.policyHash,
        coverageLimitUnits: params.policyUtxo.coverageLimitUnits,
        remainingCoverageUnits: nextRemaining,
        active: params.policyUtxo.active,
      });

      txBuilder
        .spendingPlutusScriptV3()
        .txIn(
          policyOnChainUtxo.input.txHash,
          policyOnChainUtxo.input.outputIndex,
          policyOnChainUtxo.output.amount,
          policyOnChainUtxo.output.address,
        )
        .txInInlineDatumPresent()
        .txInRedeemerValue(
          buildApplyClaimRedeemer({ claimAmountUnits, nullifierHex: params.nullifier }),
          'Mesh',
        )
        .txInScript(policyScriptCbor)
        .txOut(params.policyUtxo.scriptAddress, [{ unit: 'lovelace', quantity: '2000000' }])
        .txOutInlineDatumValue(nextPolicyDatum, 'Mesh');

      nextPolicyUtxo = {
        txHash: '',
        outputIndex: 1,
        scriptAddress: params.policyUtxo.scriptAddress,
        insurerPkh: params.policyUtxo.insurerPkh,
        policyHash: params.policyUtxo.policyHash,
        coverageLimitUnits: params.policyUtxo.coverageLimitUnits,
        remainingCoverageUnits: nextRemaining,
        active: params.policyUtxo.active,
      };
    }

    const metadata = {
      msg: ['MediClaim ZK Plutus V3 Escrow Settlement'],
      claimId: params.claimId.slice(0, 64),
      zkProofHash: params.zkProofHash.slice(0, 64),
      nullifier: params.nullifier.slice(0, 64),
    };

    const invalidHereafterSlot = posixMsToPreprodSlot(params.escrowUtxo.deadlinePosix - 60_000);
    const unsignedTx = await txBuilder
      .invalidHereafter(invalidHereafterSlot)
      .metadataValue(674, metadata)
      .txInCollateral(
        collateral.input.txHash,
        collateral.input.outputIndex,
        collateral.output.amount,
        collateral.output.address,
      )
      .changeAddress(changeAddress)
      .selectUtxosFrom(walletUtxos)
      .complete();

    const signedTx = await wallet.signTx(unsignedTx, true);
    const txHash = await wallet.submitTx(signedTx);

    if (nextPolicyUtxo) {
      nextPolicyUtxo.txHash = txHash;
    }

    return {
      txHash,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
      amountAda: params.amountAda,
      recipientAddress: params.hospitalAddress,
      settlementMode: 'plutus-v3-escrow',
      escrowId: params.escrowUtxo.id,
      nextPolicyUtxo,
    };
  },

  async refundExpiredEscrowOnCardano(params: {
    escrowCompiledCode: string;
    escrowUtxo: LockedEscrowInput;
  }): Promise<{ txHash: string; explorerUrl: string }> {
    const { provider, txBuilder } = createPreprodBuilder();
    const wallet = await BrowserWallet.enable('lace');
    const changeAddress = await wallet.getChangeAddress();
    const walletUtxos = await wallet.getUtxos();
    const collateral = await resolveCollateralUtxo(wallet, walletUtxos);

    if (Date.now() <= params.escrowUtxo.deadlinePosix) {
      throw new Error('Escrow deadline has not elapsed yet; RefundExpired is only valid after deadline_posix.');
    }

    const escrowScriptCbor = normalizePlutusV3Cbor(params.escrowCompiledCode);
    const escrowOnChainUtxo = await fetchSingleUtxoOrThrow(
      provider,
      params.escrowUtxo.txHash,
      params.escrowUtxo.outputIndex,
      'Escrow',
    );

    const invalidBeforeSlot = posixMsToPreprodSlot(params.escrowUtxo.deadlinePosix + 60_000);
    const unsignedTx = await txBuilder
      .spendingPlutusScriptV3()
      .txIn(
        escrowOnChainUtxo.input.txHash,
        escrowOnChainUtxo.input.outputIndex,
        escrowOnChainUtxo.output.amount,
        escrowOnChainUtxo.output.address,
      )
      .txInInlineDatumPresent()
      .txInRedeemerValue(buildRefundExpiredRedeemer(), 'Mesh')
      .txInScript(escrowScriptCbor)
      .requiredSignerHash(params.escrowUtxo.insurerPkh)
      .invalidBefore(invalidBeforeSlot)
      .txInCollateral(
        collateral.input.txHash,
        collateral.input.outputIndex,
        collateral.output.amount,
        collateral.output.address,
      )
      .changeAddress(changeAddress)
      .selectUtxosFrom(walletUtxos)
      .complete();

    const signedTx = await wallet.signTx(unsignedTx, true);
    const txHash = await wallet.submitTx(signedTx);

    return {
      txHash,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
    };
  },

  async deactivatePolicyOnCardano(params: {
    policyCompiledCode: string;
    policyUtxo: LockedPolicyUtxoInput;
  }): Promise<{ txHash: string; explorerUrl: string }> {
    const { provider, txBuilder } = createPreprodBuilder();
    const wallet = await BrowserWallet.enable('lace');
    const changeAddress = await wallet.getChangeAddress();
    const walletUtxos = await wallet.getUtxos();
    const collateral = await resolveCollateralUtxo(wallet, walletUtxos);

    const policyScriptCbor = normalizePlutusV3Cbor(params.policyCompiledCode);
    const policyOnChainUtxo = await fetchSingleUtxoOrThrow(
      provider,
      params.policyUtxo.txHash,
      params.policyUtxo.outputIndex,
      'Policy',
    );

    const unsignedTx = await txBuilder
      .spendingPlutusScriptV3()
      .txIn(
        policyOnChainUtxo.input.txHash,
        policyOnChainUtxo.input.outputIndex,
        policyOnChainUtxo.output.amount,
        policyOnChainUtxo.output.address,
      )
      .txInInlineDatumPresent()
      .txInRedeemerValue(buildDeactivatePolicyRedeemer(), 'Mesh')
      .txInScript(policyScriptCbor)
      .requiredSignerHash(params.policyUtxo.insurerPkh)
      .txInCollateral(
        collateral.input.txHash,
        collateral.input.outputIndex,
        collateral.output.amount,
        collateral.output.address,
      )
      .changeAddress(changeAddress)
      .selectUtxosFrom(walletUtxos)
      .complete();

    const signedTx = await wallet.signTx(unsignedTx, true);
    const txHash = await wallet.submitTx(signedTx);

    return {
      txHash,
      explorerUrl: `https://preprod.cardanoscan.io/transaction/${txHash}`,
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
      settlementMode: 'direct-transfer',
    };
  },
};
