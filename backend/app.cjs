const express = require("express");
const cors = require("cors");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { DEFAULT_PROVIDERS, createPersistentStore } = require("./store.cjs");

const CLAIM_TYPE_LABELS = {
  0: "Medical Invoice",
  1: "Prescription Drug",
  2: "Dental Procedure",
  3: "Vision Care",
  4: "Emergency Room",
};

const randomHex = (bytes = 32) => crypto.randomBytes(bytes).toString("hex");
const sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");

function computeNullifier({ patientId, providerId, serviceDate, claimType }) {
  return sha256(`mediclaim-zk-nullifier:${patientId}:${providerId}:${serviceDate}:${claimType}`);
}

function createApp(options = {}) {
  const proofServerUrl = options.proofServerUrl || process.env.PROOF_SERVER_URL || "http://localhost:6300";
  const repoRoot = options.repoRoot || path.resolve(__dirname, "..");
  const store = createPersistentStore(options.dataFilePath);

  function loadContractBlueprints() {
    const plutusPath = path.join(repoRoot, "contracts", "cardano", "plutus.json");
    const compactInfoPath = path.join(
      repoRoot,
      "contracts",
      "midnight",
      "managed",
      "claim_verifier",
      "compiler",
      "contract-info.json",
    );

    let cardano = { compiled: false, validators: [] };
    if (fs.existsSync(plutusPath)) {
      try {
        const plutus = JSON.parse(fs.readFileSync(plutusPath, "utf8"));
        const spendValidators = (plutus.validators || [])
          .filter((v) => typeof v.title === "string" && v.title.endsWith(".spend"))
          .map((v) => ({
            title: v.title,
            hash: v.hash,
            compiledCode: v.compiledCode,
            byteLength: typeof v.compiledCode === "string" ? v.compiledCode.length / 2 : 0,
          }));
        cardano = {
          compiled: spendValidators.length > 0,
          plutusVersion: plutus.preamble?.plutusVersion || "v3",
          compiler: plutus.preamble?.compiler || null,
          validators: spendValidators,
        };
      } catch {
        cardano = { compiled: false, validators: [] };
      }
    }

    let midnight = { compiled: false, circuits: [], witnesses: [], ledger: [] };
    if (fs.existsSync(compactInfoPath)) {
      try {
        const info = JSON.parse(fs.readFileSync(compactInfoPath, "utf8"));
        midnight = {
          compiled: true,
          compilerVersion: info["compiler-version"] || null,
          languageVersion: info["language-version"] || null,
          runtimeVersion: info["runtime-version"] || null,
          circuits: (info.circuits || []).map((c) => c.name),
          witnesses: (info.witnesses || []).map((w) => w.name),
          ledger: (info.ledger || []).map((l) => ({ name: l.name, storage: l.storage })),
        };
      } catch {
        midnight = { compiled: false, circuits: [], witnesses: [], ledger: [] };
      }
    }

    return { cardano, midnight };
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  function getSessionFromRequest(req) {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const state = store.getState();
    const session = state.sessions[token];
    if (!session || Date.now() > session.expiresAt) {
      if (session) {
        delete state.sessions[token];
        store.save();
      }
      return null;
    }
    return { token, ...session };
  }

  function resolveWalletKey(req) {
    const session = getSessionFromRequest(req);
    if (session?.address) return session.address;
    const candidate = req.body?.walletAddress || req.body?.walletSeed || req.params?.walletId;
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
    return "demo-preprod-wallet";
  }

  async function checkProofServer() {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1200);
      const response = await fetch(`${proofServerUrl}/health`, { signal: controller.signal });
      clearTimeout(timer);
      return response.ok ? "online" : "simulated-fallback";
    } catch {
      return "simulated-fallback";
    }
  }

  function appendAuditEvent(event) {
    const state = store.getState();
    state.auditLogs.unshift({
      id: `AUD-${Date.now().toString().slice(-6)}-${randomHex(2)}`,
      timestamp: new Date().toISOString(),
      ...event,
    });
    if (state.auditLogs.length > 200) {
      state.auditLogs.length = 200;
    }
  }

  // 1. Health Check
  app.get("/health", async (_req, res) => {
    const proofServer = await checkProofServer();
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "MediClaim ZK Hybrid Bridge (Midnight + Cardano)",
      proofServer,
    });
  });

  // 2. Authentication Endpoints (Lace DApp Connector challenge/verify/logout)
  app.post("/api/auth/challenge", (req, res) => {
    const { address } = req.body || {};
    if (!address || typeof address !== "string") {
      return res.status(400).json({ error: "Wallet address is required" });
    }

    const nonce = randomHex(24);
    const expiresAt = Date.now() + 5 * 60 * 1000;
    const state = store.getState();
    state.challenges[address] = { nonce, expiresAt };
    store.save();

    return res.json({ nonce, expiresAt });
  });

  app.post("/api/auth/verify", (req, res) => {
    const { address, signature } = req.body || {};
    if (!address || typeof address !== "string") {
      return res.status(400).json({ error: "Wallet address is required" });
    }

    const state = store.getState();
    const challenge = state.challenges[address];
    if (!challenge || Date.now() > challenge.expiresAt) {
      return res.status(401).json({ error: "Authentication challenge missing or expired" });
    }

    delete state.challenges[address];
    const token = randomHex(32);
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    state.sessions[token] = {
      address,
      signature: signature || null,
      createdAt: Date.now(),
      expiresAt,
    };
    store.save();

    return res.json({
      session: {
        token,
        expiresAt,
        address,
      },
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = req.body?.token || getSessionFromRequest(req)?.token;
    const state = store.getState();
    if (token && state.sessions[token]) {
      delete state.sessions[token];
      store.save();
    }
    return res.json({ success: true });
  });

  app.get("/api/auth/session", (req, res) => {
    const session = getSessionFromRequest(req);
    if (!session) return res.status(401).json({ authenticated: false });
    return res.json({ authenticated: true, address: session.address, expiresAt: session.expiresAt });
  });

  // 3. Wallet Connect / Generate (Demo Seed Flow)
  app.post("/api/wallet/connect", (req, res) => {
    const { seed } = req.body || {};
    if (!seed || typeof seed !== "string") {
      return res.status(400).json({ error: "Seed is required" });
    }

    const cleanSeed = seed.trim().replace(/^0x/, "");
    const hash = sha256(cleanSeed).slice(0, 40);
    const address = `mn_shield-addr_preprod1${hash}`;
    const token = randomHex(32);
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    const state = store.getState();
    state.sessions[token] = { address, seedHash: sha256(cleanSeed), createdAt: Date.now(), expiresAt };
    store.save();

    return res.json({
      address,
      seed: cleanSeed,
      balance: "1000.00 tDUST",
      session: { token, expiresAt, address },
    });
  });

  app.post("/api/wallet/generate", (_req, res) => {
    const seed = randomHex(32);
    const hash = sha256(seed).slice(0, 40);
    const address = `mn_shield-addr_preprod1${hash}`;
    const token = randomHex(32);
    const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
    const state = store.getState();
    state.sessions[token] = { address, seedHash: sha256(seed), createdAt: Date.now(), expiresAt };
    store.save();

    return res.json({
      address,
      seed,
      balance: "1000.00 tDUST",
      session: { token, expiresAt, address },
    });
  });

  // 4. Providers, Policies, Consents, Blueprints & Document Integrity
  app.get("/api/contracts/blueprints", (_req, res) => {
    res.json(loadContractBlueprints());
  });

  app.get("/api/providers", (_req, res) => {
    res.json(DEFAULT_PROVIDERS);
  });

  app.get("/api/policies", (_req, res) => {
    res.json(store.getState().policies);
  });

  app.post("/api/policies", (req, res) => {
    const { id, patientId, patientName, tier, coverageLimit } = req.body || {};
    const limit = Number(coverageLimit);
    if (!patientId || !Number.isFinite(limit) || limit <= 0) {
      return res.status(400).json({ error: "patientId and positive coverageLimit are required" });
    }

    const state = store.getState();
    const policyId = id || `POL-SL-${Math.floor(1000 + Math.random() * 9000)}`;
    const existingIndex = state.policies.findIndex((p) => p.id === policyId);
    const policy = {
      id: policyId,
      patientId,
      patientName: patientName || patientId,
      tier: tier || "Standard Cashless",
      coverageLimit: limit,
      remainingCoverage: limit,
      status: "ACTIVE",
      updatedAt: new Date().toISOString(),
    };

    if (existingIndex >= 0) {
      state.policies[existingIndex] = policy;
    } else {
      state.policies.unshift(policy);
    }

    if (!state.consents[patientId]) {
      state.consents[patientId] = {};
      for (const provider of DEFAULT_PROVIDERS) {
        state.consents[patientId][provider.id] = true;
      }
    }

    appendAuditEvent({
      action: "POLICY_CONFIGURED",
      policyId: policy.id,
      status: policy.status,
      coverageLimit: policy.coverageLimit,
    });
    store.save();
    return res.status(201).json(policy);
  });

  app.get("/api/consents/:patientId", (req, res) => {
    const { patientId } = req.params;
    const state = store.getState();
    return res.json({
      patientId,
      providers: state.consents[patientId] || {},
    });
  });

  app.post("/api/consents", (req, res) => {
    const { patientId, providerId, granted } = req.body || {};
    if (!patientId || !providerId || typeof granted !== "boolean") {
      return res.status(400).json({ error: "patientId, providerId, and boolean granted are required" });
    }

    const state = store.getState();
    if (!state.consents[patientId]) {
      state.consents[patientId] = {};
    }
    state.consents[patientId][providerId] = granted;
    appendAuditEvent({
      action: granted ? "CONSENT_GRANTED" : "CONSENT_REVOKED",
      providerId,
      status: granted ? "GRANTED" : "REVOKED",
    });
    store.save();

    return res.json({
      patientId,
      providerId,
      granted,
      providers: state.consents[patientId],
    });
  });

  app.post("/api/documents/verify-hash", (req, res) => {
    const { claimId, documentHash } = req.body || {};
    if (!claimId || !documentHash) {
      return res.status(400).json({ error: "claimId and documentHash are required" });
    }

    const state = store.getState();
    const allClaims = Object.values(state.claimsByWallet).flat();
    const claim = allClaims.find((c) => c.id === claimId);
    if (!claim) {
      return res.status(404).json({ error: "Claim not found" });
    }
    if (!claim.documentHash) {
      return res.status(400).json({ error: "Claim has no recorded document hash" });
    }

    const matches = claim.documentHash.toLowerCase() === String(documentHash).trim().toLowerCase();
    return res.json({
      claimId,
      recordedHash: claim.documentHash,
      submittedHash: documentHash,
      matches,
      status: matches ? "INTACT" : "TAMPERED",
    });
  });

  // 5. Contract Lifecycle
  app.post("/api/contract/deploy", (req, res) => {
    const contractAddress = `0x${randomHex(20)}`;
    const txHash = `0x${randomHex(32)}`;
    const blockHeight = String(Math.floor(100000 + Math.random() * 900000));
    const state = store.getState();

    state.contracts[contractAddress] = {
      deployedAt: Date.now(),
      ownerWallet: resolveWalletKey(req),
      totalClaims: 0,
      verifiedClaims: 0,
    };
    store.save();

    res.json({
      contractAddress,
      txHash,
      blockHeight,
      message: "ZK Claim Verifier contract deployed successfully",
    });
  });

  app.post("/api/contract/join", (req, res) => {
    const { contractAddress } = req.body || {};
    if (!contractAddress) {
      return res.status(400).json({ error: "Contract address required" });
    }

    const state = store.getState();
    if (!state.contracts[contractAddress]) {
      state.contracts[contractAddress] = {
        deployedAt: Date.now(),
        totalClaims: 0,
        verifiedClaims: 0,
      };
      store.save();
    }

    return res.json({
      success: true,
      message: `Joined contract ${contractAddress}`,
    });
  });

  app.get("/api/contract/:walletId/:contractAddress/state", (req, res) => {
    const { contractAddress } = req.params;
    const state = store.getState();
    const contract = state.contracts[contractAddress] || {
      deployedAt: Date.now(),
      totalClaims: 0,
      verifiedClaims: 0,
    };
    res.json({ contractAddress, ...contract });
  });

  // 6. Verify Claim (Consent + Nullifier + Policy Limit + ZK Commitment)
  app.post("/api/claims/verify", async (req, res) => {
    const {
      claimType,
      amount,
      serviceDate,
      providerId,
      patientId,
      policyId,
      description,
      metadata,
      documentHash,
      attestationSignature,
      contractAddress,
    } = req.body || {};

    const numericAmount = Number.parseFloat(amount);
    if (!providerId || !patientId || !serviceDate || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return res.status(400).json({
        error: "providerId, patientId, serviceDate, and a positive amount are required",
      });
    }

    const state = store.getState();
    const walletKey = resolveWalletKey(req);
    const provider = DEFAULT_PROVIDERS.find((p) => p.id === providerId) || {
      id: providerId,
      name: description || "Verified Medical Provider",
      type: "Provider",
      cardanoAddress: DEFAULT_PROVIDERS[0].cardanoAddress,
    };

    // Consent check (if consent map exists for this patient)
    const patientConsents = state.consents[patientId];
    if (patientConsents && patientConsents[providerId] === false) {
      return res.status(403).json({
        error: `Patient ${patientId} has revoked data-sharing consent for ${provider.name}.`,
        consentRevoked: true,
      });
    }

    // Nullifier check (prevents duplicate claims for the same patient/provider/date/type)
    const normalizedType = Number(claimType) || 0;
    const nullifier = computeNullifier({
      patientId,
      providerId,
      serviceDate,
      claimType: normalizedType,
    });

    if (state.nullifiers[nullifier]) {
      appendAuditEvent({
        action: "DUPLICATE_CLAIM_BLOCKED",
        nullifier,
        existingClaimId: state.nullifiers[nullifier],
        status: "BLOCKED",
      });
      store.save();
      return res.status(409).json({
        error: "Duplicate claim blocked: nullifier has already been spent.",
        duplicateBlocked: true,
        nullifier,
        existingClaimId: state.nullifiers[nullifier],
      });
    }

    // Policy lookup & coverage check
    const policy =
      (policyId && state.policies.find((p) => p.id === policyId)) ||
      state.policies.find((p) => p.patientId === patientId && p.status === "ACTIVE");

    const maxAllowed = policy ? policy.remainingCoverage : 500000;
    const isCovered = policy ? policy.status === "ACTIVE" && numericAmount <= maxAllowed : numericAmount <= 500000;
    const status = isCovered ? "VERIFIED" : "REJECTED";

    const claimId = `CLM-${Date.now().toString().slice(-6)}-${randomHex(2).toUpperCase()}`;
    const proofMode = await checkProofServer();
    const cleanDocHash = documentHash ? String(documentHash).trim() : null;
    const verificationHash = sha256(
      `${claimId}:${nullifier}:${patientId}:${providerId}:${numericAmount}:${serviceDate}:${cleanDocHash || "no-doc"}`
    );
    const txHash = `0x${randomHex(32)}`;
    const blockHeight = String(Math.floor(100000 + Math.random() * 900000));
    const resolvedAttestation =
      attestationSignature || sha256(`attest:${providerId}:${patientId}:${numericAmount}:${serviceDate}:${cleanDocHash || ""}`);

    let remainingCoverage = maxAllowed;
    if (status === "VERIFIED") {
      state.nullifiers[nullifier] = claimId;
      if (policy) {
        policy.remainingCoverage = Number((policy.remainingCoverage - numericAmount).toFixed(2));
        policy.updatedAt = new Date().toISOString();
        remainingCoverage = policy.remainingCoverage;
      }
    }

    if (contractAddress && state.contracts[contractAddress]) {
      state.contracts[contractAddress].totalClaims += 1;
      if (status === "VERIFIED") {
        state.contracts[contractAddress].verifiedClaims += 1;
      }
    }

    const newRecord = {
      id: claimId,
      claimType: CLAIM_TYPE_LABELS[normalizedType] || String(claimType),
      amount: numericAmount,
      status,
      serviceDate,
      verificationDate: new Date().toISOString(),
      providerId,
      providerName: provider.name,
      providerAddress: provider.cardanoAddress,
      patientId,
      policyId: policy ? policy.id : null,
      nullifier,
      documentHash: cleanDocHash,
      attestationSignature: resolvedAttestation,
      verificationHash,
      proofMode,
      txHash,
      blockHeight,
      metadata: metadata || "",
      settlementTxHash: null,
      settlementExplorerUrl: null,
      settlementAmountAda: null,
      settledAt: null,
    };

    if (!state.claimsByWallet[walletKey]) {
      state.claimsByWallet[walletKey] = [];
    }
    state.claimsByWallet[walletKey].unshift(newRecord);

    appendAuditEvent({
      action: status === "VERIFIED" ? "CLAIM_VERIFIED" : "CLAIM_REJECTED",
      claimId,
      nullifier,
      verificationHash,
      documentHash: cleanDocHash,
      proofMode,
      status,
    });
    store.save();

    return res.json({
      claimId,
      status,
      verificationHash,
      nullifier,
      documentHash: cleanDocHash,
      remainingCoverage,
      policyId: policy ? policy.id : null,
      providerAddress: provider.cardanoAddress,
      proofMode,
      timestamp: Date.now(),
      message:
        status === "VERIFIED"
          ? `Zero-Knowledge commitment verified (${proofMode}). Nullifier recorded; private medical data kept off-chain.`
          : `Claim rejected: Amount LKR ${numericAmount.toLocaleString()} exceeds remaining coverage (LKR ${maxAllowed.toLocaleString()}).`,
      txHash,
      blockHeight,
    });
  });

  // 7. Record Cardano Settlement Transaction
  app.post("/api/claims/:claimId/settle", (req, res) => {
    const { claimId } = req.params;
    const { txHash, explorerUrl, amountAda, recipientAddress } = req.body || {};
    if (!txHash) {
      return res.status(400).json({ error: "txHash is required" });
    }

    const state = store.getState();
    const allClaims = Object.values(state.claimsByWallet).flat();
    const claim = allClaims.find((c) => c.id === claimId);
    if (!claim) {
      return res.status(404).json({ error: "Claim not found" });
    }

    claim.settlementTxHash = txHash;
    claim.settlementExplorerUrl = explorerUrl || `https://preprod.cardanoscan.io/transaction/${txHash}`;
    claim.settlementAmountAda = Number(amountAda) || null;
    claim.recipientAddress = recipientAddress || claim.providerAddress;
    claim.settledAt = new Date().toISOString();

    appendAuditEvent({
      action: "CARDANO_SETTLEMENT_RECORDED",
      claimId,
      nullifier: claim.nullifier,
      verificationHash: claim.verificationHash,
      settlementTxHash: claim.settlementTxHash,
      settlementExplorerUrl: claim.settlementExplorerUrl,
      status: "SETTLED",
    });
    store.save();

    return res.json(claim);
  });

  // 8. Claims Queries
  app.get("/api/claims/:walletId", (req, res) => {
    const { walletId } = req.params;
    const state = store.getState();
    if (walletId === "all") {
      return res.json(Object.values(state.claimsByWallet).flat());
    }
    const claims = state.claimsByWallet[walletId] || [];
    return res.json(claims);
  });

  app.get("/api/claims/:walletId/:claimId", (req, res) => {
    const { walletId, claimId } = req.params;
    const state = store.getState();
    const pool = walletId === "all" ? Object.values(state.claimsByWallet).flat() : state.claimsByWallet[walletId] || [];
    const found = pool.find((c) => c.id === claimId);
    if (!found) return res.status(404).json({ error: "Claim not found" });
    return res.json(found);
  });

  // 9. Public Pseudonymous Audit Feed (No patient PII or raw clinical descriptions)
  app.get("/api/audit", (_req, res) => {
    const state = store.getState();
    const allClaims = Object.values(state.claimsByWallet).flat();
    const publicClaims = allClaims.map((c) => ({
      claimId: c.id,
      status: c.status,
      verificationDate: c.verificationDate,
      verificationHash: c.verificationHash,
      nullifier: c.nullifier,
      documentHash: c.documentHash,
      proofMode: c.proofMode,
      settlementTxHash: c.settlementTxHash,
      settlementExplorerUrl: c.settlementExplorerUrl,
      settledAt: c.settledAt,
    }));
    res.json({
      claims: publicClaims,
      events: state.auditLogs,
    });
  });

  return app;
}

module.exports = { createApp, computeNullifier };
