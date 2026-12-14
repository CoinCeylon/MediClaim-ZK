/**
 * Real API integration for MediClaim-ZK.
 * Connects the React SPA to the persistent Express 5 API bridge.
 */

export interface ProviderInfo {
  id: string;
  name: string;
  type: string;
  cardanoAddress: string;
}

export interface CardanoPolicyUtxoRef {
  txHash: string;
  outputIndex: number;
  scriptAddress: string;
  insurerPkh: string;
  policyHash: string;
  coverageLimitUnits: number;
  remainingCoverageUnits: number;
  active: boolean;
  updatedAt?: string;
}

export interface CardanoEscrowRecord {
  id: string;
  txHash: string;
  outputIndex: number;
  scriptAddress: string;
  providerId: string;
  providerName: string;
  policyId?: string | null;
  hospitalAddress: string;
  insurerAddress: string;
  insurerPkh: string;
  hospitalPkh: string;
  maxPayoutLovelace: number;
  deadlinePosix: number;
  status: 'LOCKED' | 'SETTLED' | 'REFUNDED';
  createdAt: string;
  settledTxHash?: string | null;
  settledClaimId?: string | null;
  settledAt?: string | null;
  refundTxHash?: string | null;
  refundedAt?: string | null;
}

export interface PolicyRecord {
  id: string;
  patientId: string;
  patientName: string;
  tier: string;
  coverageLimit: number;
  remainingCoverage: number;
  status: string;
  updatedAt: string;
  cardanoUtxo?: CardanoPolicyUtxoRef;
}

export interface MidnightProofReceipt {
  contractAddress?: string | null;
  txHash: string;
  blockHeight?: string;
  commitment: string;
  nullifier?: string;
  networkId?: string;
}

export interface ClaimSubmissionRequest {
  claimType: number;
  amount: string;
  serviceDate: string;
  providerId: string;
  patientId: string;
  policyId?: string;
  description: string;
  metadata: string;
  documentHash?: string;
  attestationSignature?: string;
  walletAddress?: string;
  walletSeed?: string;
  contractAddress?: string;
  midnightProof?: MidnightProofReceipt;
}

export interface ClaimVerificationResponse {
  claimId: string;
  status: 'VERIFIED' | 'REJECTED' | 'PENDING';
  verificationHash: string;
  nullifier: string;
  documentHash?: string | null;
  remainingCoverage: number;
  policyId?: string | null;
  providerAddress?: string;
  proofMode?: string;
  midnightContractAddress?: string | null;
  timestamp: number;
  message: string;
  txHash?: string;
  blockHeight?: string;
}

export interface ClaimRecord {
  id: string;
  claimType: string;
  amount: number;
  status: 'VERIFIED' | 'REJECTED' | 'PENDING';
  serviceDate: string;
  verificationDate: string;
  providerId: string;
  providerName: string;
  providerAddress?: string;
  patientId?: string;
  policyId?: string | null;
  nullifier?: string;
  documentHash?: string | null;
  attestationSignature?: string;
  verificationHash: string;
  proofMode?: string;
  midnightContractAddress?: string | null;
  txHash?: string;
  blockHeight?: string;
  metadata?: string;
  settlementTxHash?: string | null;
  settlementExplorerUrl?: string | null;
  settlementAmountAda?: number | null;
  recipientAddress?: string | null;
  settledAt?: string | null;
}

export interface ActiveMidnightContractResponse {
  active: boolean;
  contractAddress: string | null;
  txHash?: string;
  blockHeight?: string;
  networkId?: string;
  mode?: string;
  deployedAt?: number;
  ownerWallet?: string;
}

export interface WalletConnection {
  address: string;
  seed: string;
  balance?: string;
  session?: {
    token: string;
    expiresAt: number;
    address: string;
  };
}

export interface ContractDeploymentResult {
  contractAddress: string;
  txHash: string;
  blockHeight: string;
  networkId?: string;
  mode?: string;
  message: string;
}

export interface AuditFeedResponse {
  claims: Array<{
    claimId: string;
    status: string;
    verificationDate: string;
    verificationHash: string;
    nullifier?: string;
    documentHash?: string | null;
    proofMode?: string;
    midnightContractAddress?: string | null;
    midnightTxHash?: string | null;
    settlementTxHash?: string | null;
    settlementExplorerUrl?: string | null;
    settlementMode?: string | null;
    settledAt?: string | null;
  }>;
  events: Array<{
    id: string;
    timestamp: string;
    action: string;
    claimId?: string;
    policyId?: string;
    providerId?: string;
    nullifier?: string;
    verificationHash?: string;
    settlementTxHash?: string;
    status?: string;
  }>;
}

export interface ContractBlueprintsResponse {
  cardano: {
    compiled: boolean;
    plutusVersion?: string;
    compiler?: { name: string; version: string } | null;
    validators: Array<{
      title: string;
      hash: string;
      compiledCode: string;
      byteLength: number;
    }>;
  };
  midnight: {
    compiled: boolean;
    compilerVersion?: string | null;
    languageVersion?: string | null;
    runtimeVersion?: string | null;
    circuits: string[];
    witnesses: string[];
    ledger: Array<{ name: string; storage: string }>;
  };
}

export class ClaimApiError extends Error {
  status: number;
  duplicateBlocked?: boolean;
  consentRevoked?: boolean;
  nullifier?: string;
  existingClaimId?: string;

  constructor(
    message: string,
    status: number,
    details?: {
      duplicateBlocked?: boolean;
      consentRevoked?: boolean;
      nullifier?: string;
      existingClaimId?: string;
    },
  ) {
    super(message);
    this.name = 'ClaimApiError';
    this.status = status;
    this.duplicateBlocked = details?.duplicateBlocked;
    this.consentRevoked = details?.consentRevoked;
    this.nullifier = details?.nullifier;
    this.existingClaimId = details?.existingClaimId;
  }
}

const SESSION_STORAGE_KEY = 'mediclaim_session';

interface StoredSession {
  walletAddress: string | null;
  walletSeed: string | null;
  contractAddress: string | null;
  sessionToken: string | null;
  sessionExpiry: number | null;
}

export class RealClaimAPI {
  private baseUrl: string;
  private walletSeed: string | null = null;
  private contractAddress: string | null = null;
  private sessionToken: string | null = null;
  private sessionExpiry: number | null = null;
  private walletAddress: string | null = null;

  constructor(baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3001') {
    this.baseUrl = baseUrl;
    this.restoreSession();
  }

  getBaseUrl(): string {
    return this.baseUrl;
  }

  private restoreSession(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) {
        const legacyAddr = localStorage.getItem('mediclaim_wallet');
        if (legacyAddr) this.walletAddress = legacyAddr;
        return;
      }
      const parsed = JSON.parse(raw) as StoredSession;
      this.walletAddress = parsed.walletAddress;
      this.walletSeed = parsed.walletSeed;
      this.contractAddress = parsed.contractAddress;
      this.sessionToken = parsed.sessionToken;
      this.sessionExpiry = parsed.sessionExpiry;
    } catch {
      // Ignore malformed local storage
    }
  }

  private persistSession(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const payload: StoredSession = {
        walletAddress: this.walletAddress,
        walletSeed: this.walletSeed,
        contractAddress: this.contractAddress,
        sessionToken: this.sessionToken,
        sessionExpiry: this.sessionExpiry,
      };
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  private async parseError(response: Response, fallbackMessage: string): Promise<ClaimApiError> {
    try {
      const body = await response.json();
      return new ClaimApiError(body.error || fallbackMessage, response.status, {
        duplicateBlocked: body.duplicateBlocked,
        consentRevoked: body.consentRevoked,
        nullifier: body.nullifier,
        existingClaimId: body.existingClaimId,
      });
    } catch {
      return new ClaimApiError(fallbackMessage, response.status);
    }
  }

  async connectWallet(seed: string): Promise<WalletConnection> {
    const response = await fetch(`${this.baseUrl}/api/wallet/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seed }),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to connect wallet');
    }

    const result = (await response.json()) as WalletConnection;
    this.walletSeed = result.seed;
    this.walletAddress = result.address;
    if (result.session) {
      this.sessionToken = result.session.token;
      this.sessionExpiry = result.session.expiresAt;
    }
    this.persistSession();
    return result;
  }

  async generateWallet(): Promise<WalletConnection> {
    const response = await fetch(`${this.baseUrl}/api/wallet/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to generate wallet');
    }

    const result = (await response.json()) as WalletConnection;
    this.walletSeed = result.seed;
    this.walletAddress = result.address;
    if (result.session) {
      this.sessionToken = result.session.token;
      this.sessionExpiry = result.session.expiresAt;
    }
    this.persistSession();
    return result;
  }

  async getActiveMidnightContract(): Promise<ActiveMidnightContractResponse> {
    const response = await fetch(`${this.baseUrl}/api/contract/active`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to query active Midnight contract');
    }
    return response.json();
  }

  async deployContract(override?: {
    contractAddress: string;
    txHash: string;
    blockHeight?: string;
    networkId?: string;
    mode?: string;
  }): Promise<ContractDeploymentResult> {
    const response = await fetch(`${this.baseUrl}/api/contract/deploy`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({
        walletAddress: this.getActiveWalletAddress(),
        walletSeed: this.walletSeed,
        ...override,
      }),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to deploy contract');
    }

    const result = (await response.json()) as ContractDeploymentResult;
    this.contractAddress = result.contractAddress;
    this.persistSession();
    return result;
  }

  async joinContract(contractAddress: string): Promise<{ success: boolean; message: string }> {
    const response = await fetch(`${this.baseUrl}/api/contract/join`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({
        walletAddress: this.getActiveWalletAddress(),
        contractAddress,
      }),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to join contract');
    }

    const result = await response.json();
    this.contractAddress = contractAddress;
    this.persistSession();
    return result;
  }

  async verifyClaim(claimData: ClaimSubmissionRequest): Promise<ClaimVerificationResponse> {
    const requestData: ClaimSubmissionRequest = {
      ...claimData,
      walletAddress: claimData.walletAddress || this.getActiveWalletAddress() || undefined,
      walletSeed: this.walletSeed || undefined,
      contractAddress: this.contractAddress || undefined,
    };

    const response = await fetch(`${this.baseUrl}/api/claims/verify`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(requestData),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to verify claim');
    }

    return response.json();
  }

  async recordSettlement(
    claimId: string,
    payload: {
      txHash: string;
      explorerUrl: string;
      amountAda: number;
      recipientAddress: string;
      settlementMode?: 'plutus-v3-escrow' | 'direct-transfer';
      escrowId?: string;
      nextPolicyUtxo?: CardanoPolicyUtxoRef;
    },
  ): Promise<ClaimRecord> {
    const response = await fetch(`${this.baseUrl}/api/claims/${encodeURIComponent(claimId)}/settle`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to record Cardano settlement');
    }

    return response.json();
  }

  async getCardanoEscrows(filter?: {
    status?: string;
    providerId?: string;
    policyId?: string;
  }): Promise<CardanoEscrowRecord[]> {
    const params = new URLSearchParams();
    if (filter?.status) params.set('status', filter.status);
    if (filter?.providerId) params.set('providerId', filter.providerId);
    if (filter?.policyId) params.set('policyId', filter.policyId);
    const qs = params.toString();
    const response = await fetch(`${this.baseUrl}/api/cardano/escrows${qs ? `?${qs}` : ''}`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load Cardano escrows');
    }
    return response.json();
  }

  async recordCardanoEscrow(payload: {
    txHash: string;
    outputIndex: number;
    scriptAddress: string;
    providerId: string;
    policyId?: string | null;
    hospitalAddress: string;
    insurerAddress: string;
    insurerPkh: string;
    hospitalPkh: string;
    maxPayoutLovelace: number;
    deadlinePosix: number;
  }): Promise<CardanoEscrowRecord> {
    const response = await fetch(`${this.baseUrl}/api/cardano/escrows`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to record Cardano escrow');
    }
    return response.json();
  }

  async recordEscrowRefund(escrowId: string, txHash: string): Promise<CardanoEscrowRecord> {
    const response = await fetch(`${this.baseUrl}/api/cardano/escrows/${encodeURIComponent(escrowId)}/refund`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ txHash }),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to record escrow refund');
    }
    return response.json();
  }

  async recordPolicyCardanoUtxo(policyId: string, payload: CardanoPolicyUtxoRef): Promise<PolicyRecord> {
    const response = await fetch(`${this.baseUrl}/api/policies/${encodeURIComponent(policyId)}/cardano-utxo`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to record policy Cardano UTxO');
    }
    return response.json();
  }

  async getClaims(walletAddressOverride?: string): Promise<ClaimRecord[]> {
    const walletId = walletAddressOverride || this.getActiveWalletAddress() || 'all';
    const response = await fetch(`${this.baseUrl}/api/claims/${encodeURIComponent(walletId)}`, {
      method: 'GET',
      headers: this.getAuthHeaders(),
    });

    if (!response.ok) {
      throw await this.parseError(response, 'Failed to get claims');
    }

    return response.json();
  }

  async getClaimStatus(claimId: string): Promise<ClaimRecord | null> {
    const walletId = this.getActiveWalletAddress() || 'all';
    const response = await fetch(
      `${this.baseUrl}/api/claims/${encodeURIComponent(walletId)}/${encodeURIComponent(claimId)}`,
      {
        method: 'GET',
        headers: this.getAuthHeaders(),
      },
    );

    if (!response.ok) {
      if (response.status === 404) return null;
      throw await this.parseError(response, 'Failed to get claim status');
    }

    return response.json();
  }

  async getProviders(): Promise<ProviderInfo[]> {
    const response = await fetch(`${this.baseUrl}/api/providers`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load providers');
    }
    return response.json();
  }

  async getPolicies(): Promise<PolicyRecord[]> {
    const response = await fetch(`${this.baseUrl}/api/policies`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load policies');
    }
    return response.json();
  }

  async savePolicy(payload: {
    id?: string;
    patientId: string;
    patientName?: string;
    tier?: string;
    coverageLimit: number;
  }): Promise<PolicyRecord> {
    const response = await fetch(`${this.baseUrl}/api/policies`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to save policy');
    }
    return response.json();
  }

  async getConsents(patientId: string): Promise<{ patientId: string; providers: Record<string, boolean> }> {
    const response = await fetch(`${this.baseUrl}/api/consents/${encodeURIComponent(patientId)}`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load consents');
    }
    return response.json();
  }

  async setConsent(
    patientId: string,
    providerId: string,
    granted: boolean,
  ): Promise<{ patientId: string; providerId: string; granted: boolean; providers: Record<string, boolean> }> {
    const response = await fetch(`${this.baseUrl}/api/consents`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ patientId, providerId, granted }),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to update consent');
    }
    return response.json();
  }

  async verifyDocumentHash(
    claimId: string,
    documentHash: string,
  ): Promise<{ claimId: string; recordedHash: string; submittedHash: string; matches: boolean; status: string }> {
    const response = await fetch(`${this.baseUrl}/api/documents/verify-hash`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ claimId, documentHash }),
    });
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to verify document hash');
    }
    return response.json();
  }

  async getAuditFeed(): Promise<AuditFeedResponse> {
    const response = await fetch(`${this.baseUrl}/api/audit`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load audit feed');
    }
    return response.json();
  }

  async getContractBlueprints(): Promise<ContractBlueprintsResponse> {
    const response = await fetch(`${this.baseUrl}/api/contracts/blueprints`);
    if (!response.ok) {
      throw await this.parseError(response, 'Failed to load compiled smart contract blueprints');
    }
    return response.json();
  }

  async checkHealth(): Promise<{ status: string; timestamp: string; service: string; proofServer: string }> {
    const response = await fetch(`${this.baseUrl}/health`);
    if (!response.ok) {
      throw new Error('API bridge is not accessible');
    }
    return response.json();
  }

  async authenticateWithLace(address: string, sessionToken: string, expiresAt: number): Promise<void> {
    this.walletAddress = address;
    this.sessionToken = sessionToken;
    this.sessionExpiry = expiresAt;
    this.walletSeed = null;
    this.persistSession();
  }

  setActiveAddress(address: string): void {
    this.walletAddress = address;
    this.persistSession();
  }

  private getActiveWalletAddress(): string | null {
    if (this.walletAddress) return this.walletAddress;
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('mediclaim_wallet');
    }
    return null;
  }

  isSessionValid(): boolean {
    return !!(this.sessionToken && this.sessionExpiry && Date.now() < this.sessionExpiry);
  }

  private getAuthHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.sessionToken && this.isSessionValid()) {
      headers['Authorization'] = `Bearer ${this.sessionToken}`;
    }

    return headers;
  }

  getWalletInfo(): {
    seed: string | null;
    contractAddress: string | null;
    address: string | null;
    sessionToken: string | null;
  } {
    return {
      seed: this.walletSeed,
      contractAddress: this.contractAddress,
      address: this.getActiveWalletAddress(),
      sessionToken: this.sessionToken,
    };
  }

  disconnect(): void {
    this.walletSeed = null;
    this.contractAddress = null;
    this.walletAddress = null;
    this.sessionToken = null;
    this.sessionExpiry = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }
}

export const realClaimAPI = new RealClaimAPI();
