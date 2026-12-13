import * as compactRuntime from '@midnight-ntwrk/compact-runtime';
import { CompiledContract } from '@midnightntwrk/compact-js';
import type { ConnectedAPI } from '@midnightntwrk/dapp-connector-api';
import {
  deployContract,
  findDeployedContract,
  getPublicStates,
  type Ledger9ContractProviders,
} from '@midnightntwrk/midnight-js-contracts';
import {
  dappConnectorNetwork,
  dappConnectorProofProvider,
  dappConnectorWalletProviders,
} from '@midnightntwrk/midnight-js-dapp-connector-proof-provider';
import { FetchZkConfigProvider } from '@midnightntwrk/midnight-js-fetch-zk-config-provider';
import { httpClientProofProvider } from '@midnightntwrk/midnight-js-http-client-proof-provider';
import { indexerPublicDataProvider } from '@midnightntwrk/midnight-js-indexer-public-data-provider';
import { levelPrivateStateProvider } from '@midnightntwrk/midnight-js-level-private-state-provider';
import { CostModel } from '@midnightntwrk/midnight-js-protocol/v9';
import { ContractState as ProtocolContractState } from '@midnightntwrk/midnight-js-protocol/v9/compact-runtime';
import { Contract as ClaimVerifierContract, ledger as readClaimLedger, type Ledger, type Witnesses } from '@midnight-contract/contract/index.js';
import { sha256Hex } from './crypto-utils';

export type MidnightProvingMode = 'lace' | 'proof-server';

export interface ClaimWitnessPrivateState {
  patientSecret: Uint8Array;
  diagnosisHash: Uint8Array;
  claimAmount: bigint;
  policyRemainingCoverage: bigint;
  providerAttestation: Uint8Array;
}

export interface MidnightClaimProofInput {
  claimIdHint: string;
  patientId: string;
  providerId: string;
  serviceDate: string;
  claimType: number;
  amountLkr: number;
  policyRemainingCoverageLkr: number;
  documentHash?: string;
  attestationSignature: string;
  privateNotes?: string;
  walletAddress: string;
}

export interface MidnightDeployResult {
  contractAddress: string;
  txHash: string;
  txId: string;
  blockHeight: string;
  networkId: string;
}

export interface MidnightCallResult {
  contractAddress: string;
  txHash: string;
  txId: string;
  blockHeight: string;
  commitmentHex: string;
  nullifierHex: string;
  networkId: string;
}

export interface MidnightLedgerSnapshot {
  verifiedClaimsCount: number;
  spentNullifiersCount: number;
  verifiedCommitmentsCount: number;
}

const BYTES32_VECTOR_2 = new compactRuntime.CompactTypeVector(2, new compactRuntime.CompactTypeBytes(32));
const UINT64_MAX = 18_446_744_073_709_551_615n;
const memoryPasswords = new Map<string, string>();

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes32(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new Error('Expected a 64-character hex string for Bytes<32>.');
  }
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Bytes32(input: string): Promise<Uint8Array> {
  const hex = await sha256Hex(input);
  return hexToBytes32(hex);
}

/**
 * Scales LKR amounts into integer paisa (x100) for Compact Uint<64> comparisons.
 */
export function toLkrPaisaUint64(amountLkr: number): bigint {
  if (!Number.isFinite(amountLkr) || amountLkr <= 0) {
    throw new Error('Claim amount must be a positive number.');
  }
  const scaled = BigInt(Math.round(amountLkr * 100));
  if (scaled <= 0n || scaled > UINT64_MAX) {
    throw new Error('Claim amount exceeds Uint<64> bounds.');
  }
  return scaled;
}

export function validateClaimWitnessBounds(amountLkr: number, remainingCoverageLkr: number): void {
  const amount = toLkrPaisaUint64(amountLkr);
  const remaining = BigInt(Math.max(0, Math.round(remainingCoverageLkr * 100)));
  if (amount > remaining) {
    throw new Error(
      `Claim amount (LKR ${amountLkr.toLocaleString()}) exceeds remaining policy coverage (LKR ${remainingCoverageLkr.toLocaleString()}).`,
    );
  }
}

export function computeServiceTagInput(params: {
  providerId: string;
  serviceDate: string;
  claimType: number;
}): string {
  return `mediclaim-zk-service:${params.providerId}:${params.serviceDate}:${params.claimType}`;
}

export function computeCompactNullifierHex(patientSecretBytes32: Uint8Array, serviceTagBytes32: Uint8Array): string {
  const digest = compactRuntime.persistentHash(BYTES32_VECTOR_2, [
    new Uint8Array(patientSecretBytes32),
    new Uint8Array(serviceTagBytes32),
  ]);
  return bytesToHex(digest);
}

export function createEmptyWitnessState(): ClaimWitnessPrivateState {
  return {
    patientSecret: new Uint8Array(new ArrayBuffer(32)),
    diagnosisHash: new Uint8Array(new ArrayBuffer(32)),
    claimAmount: 1n,
    policyRemainingCoverage: 1n,
    providerAttestation: new Uint8Array(new ArrayBuffer(32)),
  };
}

export const claimVerifierWitnesses: Witnesses<ClaimWitnessPrivateState> = {
  patientSecret(context: compactRuntime.WitnessContext<Ledger, ClaimWitnessPrivateState>) {
    return [context.privateState, new Uint8Array(context.privateState.patientSecret)];
  },
  diagnosisHash(context: compactRuntime.WitnessContext<Ledger, ClaimWitnessPrivateState>) {
    return [context.privateState, new Uint8Array(context.privateState.diagnosisHash)];
  },
  claimAmount(context: compactRuntime.WitnessContext<Ledger, ClaimWitnessPrivateState>) {
    return [context.privateState, context.privateState.claimAmount];
  },
  policyRemainingCoverage(context: compactRuntime.WitnessContext<Ledger, ClaimWitnessPrivateState>) {
    return [context.privateState, context.privateState.policyRemainingCoverage];
  },
  providerAttestation(context: compactRuntime.WitnessContext<Ledger, ClaimWitnessPrivateState>) {
    return [context.privateState, new Uint8Array(context.privateState.providerAttestation)];
  },
};

function readEnv(key: string): string | undefined {
  const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  return metaEnv?.[key] || (typeof process !== 'undefined' ? process.env?.[key] : undefined);
}

export function getMidnightAssetsBaseUrl(apiBaseUrl?: string): string {
  const base = (apiBaseUrl || readEnv('VITE_API_URL') || 'http://localhost:3001').replace(/\/+$/, '');
  return `${base}/api/contracts/midnight-assets`;
}

export function getDefaultProofServerUrl(): string {
  return (readEnv('VITE_PROOF_SERVER_URL') || 'http://localhost:6300').replace(/\/+$/, '');
}

export function buildClaimVerifierCompiledContract(assetsBaseUrl?: string) {
  return CompiledContract.make('claim_verifier', ClaimVerifierContract).pipe(
    CompiledContract.withWitnesses(claimVerifierWitnesses),
    CompiledContract.withCompiledFileAssets(assetsBaseUrl || getMidnightAssetsBaseUrl()),
  );
}

function getOrCreatePrivateStoragePassword(accountId: string): string {
  const key = `mediclaim_midnight_ps_${accountId.slice(0, 24)}`;
  if (typeof localStorage !== 'undefined') {
    const existing = localStorage.getItem(key);
    if (existing && existing.length >= 24) {
      return existing;
    }
  } else {
    const cached = memoryPasswords.get(key);
    if (cached) return cached;
  }

  // Generate an unpredictable mixed-class password satisfying Midnight's validatePassword policy
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_';
  const pool = upper + lower + digits + symbols;
  const randomBytes = new Uint8Array(28);
  globalThis.crypto.getRandomValues(randomBytes);

  const chars: string[] = [
    upper[randomBytes[0] % upper.length],
    lower[randomBytes[1] % lower.length],
    digits[randomBytes[2] % digits.length],
    symbols[randomBytes[3] % symbols.length],
  ];
  for (let i = 4; i < randomBytes.length; i += 1) {
    let candidate = pool[randomBytes[i] % pool.length];
    while (chars.length > 0 && candidate === chars[chars.length - 1]) {
      candidate = pool[(pool.indexOf(candidate) + 7) % pool.length];
    }
    chars.push(candidate);
  }
  const password = chars.join('');

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(key, password);
  } else {
    memoryPasswords.set(key, password);
  }
  return password;
}

export async function createMidnightProviders(
  connectedApi: ConnectedAPI,
  options?: {
    provingMode?: MidnightProvingMode;
    proofServerUrl?: string;
    assetsBaseUrl?: string;
    ttlSeconds?: number;
  },
): Promise<{
  providers: Ledger9ContractProviders<ClaimVerifierContract<ClaimWitnessPrivateState>>;
  networkId: string;
  dispose: () => Promise<void>;
}> {
  const assetsBaseUrl = options?.assetsBaseUrl || getMidnightAssetsBaseUrl();
  const provingMode = options?.provingMode || 'lace';
  const proofServerUrl = (options?.proofServerUrl || getDefaultProofServerUrl()).replace(/\/+$/, '');

  const network = await dappConnectorNetwork(connectedApi);
  const zkConfigProvider = new FetchZkConfigProvider<'verifyClaim'>(assetsBaseUrl);
  const publicDataProvider = indexerPublicDataProvider(network.indexer);
  const { walletProvider, midnightProvider } = await dappConnectorWalletProviders(connectedApi);

  const proofProvider =
    provingMode === 'proof-server'
      ? httpClientProofProvider({ url: proofServerUrl, zkConfigProvider })
      : await dappConnectorProofProvider(connectedApi, zkConfigProvider, CostModel.initialCostModel());

  const coinPublicKey = walletProvider.getCoinPublicKey();
  const privateStateProvider = levelPrivateStateProvider({
    privateStateStoreName: 'mediclaim-private-state',
    signingKeyStoreName: 'mediclaim-signing-keys',
    accountId: coinPublicKey,
    privateStoragePasswordProvider: () => getOrCreatePrivateStoragePassword(coinPublicKey),
  });

  const providers: Ledger9ContractProviders<ClaimVerifierContract<ClaimWitnessPrivateState>> = {
    privateStateProvider,
    publicDataProvider,
    zkConfigProvider,
    proofProvider,
    walletProvider,
    midnightProvider,
    config: {
      networkId: network.networkId,
      ttlSeconds: options?.ttlSeconds ?? 300,
    },
  };

  return {
    providers,
    networkId: network.networkId,
    dispose: async () => {
      await publicDataProvider.dispose().catch(() => undefined);
    },
  };
}

export async function deployClaimVerifier(
  connectedApi: ConnectedAPI,
  options?: {
    provingMode?: MidnightProvingMode;
    proofServerUrl?: string;
    assetsBaseUrl?: string;
  },
): Promise<MidnightDeployResult> {
  const { providers, networkId, dispose } = await createMidnightProviders(connectedApi, options);
  try {
    const compiledContract = buildClaimVerifierCompiledContract(options?.assetsBaseUrl);
    const deployed = await deployContract(providers, {
      compiledContract,
      privateStateId: 'mediclaim-verifier-deployer',
      initialPrivateState: createEmptyWitnessState(),
    });

    return {
      contractAddress: deployed.deployTxData.public.contractAddress,
      txHash: deployed.deployTxData.public.txHash,
      txId: deployed.deployTxData.public.txId,
      blockHeight: String(deployed.deployTxData.public.blockHeight),
      networkId,
    };
  } finally {
    await dispose();
  }
}

export async function buildClaimWitnessInputs(input: MidnightClaimProofInput): Promise<{
  claimIdBytes: Uint8Array;
  serviceTagBytes: Uint8Array;
  privateState: ClaimWitnessPrivateState;
  nullifierHex: string;
}> {
  validateClaimWitnessBounds(input.amountLkr, input.policyRemainingCoverageLkr);

  const [claimIdBytes, serviceTagBytes, patientSecret, diagnosisHash, providerAttestation] = await Promise.all([
    sha256Bytes32(input.claimIdHint),
    sha256Bytes32(
      computeServiceTagInput({
        providerId: input.providerId,
        serviceDate: input.serviceDate,
        claimType: input.claimType,
      }),
    ),
    sha256Bytes32(`mediclaim-patient-secret:${input.patientId}:${input.walletAddress}`),
    input.documentHash && /^[0-9a-fA-F]{64}$/.test(input.documentHash.trim().replace(/^0x/i, ''))
      ? Promise.resolve(hexToBytes32(input.documentHash))
      : sha256Bytes32(`mediclaim-diagnosis:${input.privateNotes || input.claimIdHint}`),
    /^[0-9a-fA-F]{64}$/.test(input.attestationSignature.trim().replace(/^0x/i, ''))
      ? Promise.resolve(hexToBytes32(input.attestationSignature))
      : sha256Bytes32(input.attestationSignature),
  ]);

  const claimAmount = toLkrPaisaUint64(input.amountLkr);
  const policyRemainingCoverage = BigInt(Math.round(input.policyRemainingCoverageLkr * 100));
  const nullifierHex = computeCompactNullifierHex(patientSecret, serviceTagBytes);

  return {
    claimIdBytes,
    serviceTagBytes,
    nullifierHex,
    privateState: {
      patientSecret,
      diagnosisHash,
      claimAmount,
      policyRemainingCoverage,
      providerAttestation,
    },
  };
}

export async function proveAndSubmitClaim(
  connectedApi: ConnectedAPI,
  contractAddress: string,
  input: MidnightClaimProofInput,
  options?: {
    provingMode?: MidnightProvingMode;
    proofServerUrl?: string;
    assetsBaseUrl?: string;
  },
): Promise<MidnightCallResult> {
  const { claimIdBytes, serviceTagBytes, privateState, nullifierHex } = await buildClaimWitnessInputs(input);
  const { providers, networkId, dispose } = await createMidnightProviders(connectedApi, options);

  try {
    const compiledContract = buildClaimVerifierCompiledContract(options?.assetsBaseUrl);
    const privateStateId = `mediclaim-claim-${bytesToHex(claimIdBytes).slice(0, 16)}`;

    const found = await findDeployedContract(providers, {
      compiledContract,
      contractAddress,
      privateStateId,
      initialPrivateState: privateState,
    });

    const callTxData = await found.callTx.verifyClaim(claimIdBytes, serviceTagBytes);
    const commitmentHex = bytesToHex(new Uint8Array(callTxData.private.result));

    return {
      contractAddress,
      txHash: callTxData.public.txHash,
      txId: callTxData.public.txId,
      blockHeight: String(callTxData.public.blockHeight),
      commitmentHex,
      nullifierHex,
      networkId,
    };
  } finally {
    await dispose();
  }
}

export async function fetchMidnightLedgerSnapshot(
  connectedApi: ConnectedAPI,
  contractAddress: string,
): Promise<MidnightLedgerSnapshot | null> {
  const network = await dappConnectorNetwork(connectedApi);
  const publicDataProvider = indexerPublicDataProvider(network.indexer);
  try {
    const states = await getPublicStates(publicDataProvider, contractAddress);
    const deserialized = states.contractState.deserialize({ v9: ProtocolContractState });
    const decoded = readClaimLedger(deserialized.data);
    return {
      verifiedClaimsCount: Number(decoded.verifiedClaimsCount),
      spentNullifiersCount: Number(decoded.spentNullifiers.size()),
      verifiedCommitmentsCount: Number(decoded.verifiedCommitments.size()),
    };
  } catch {
    return null;
  } finally {
    await publicDataProvider.dispose().catch(() => undefined);
  }
}
