import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Badge } from './ui/badge';
import { Alert, AlertDescription } from './ui/alert';
import {
  claimAPI,
  type ActiveMidnightContractResponse,
  type AuditFeedResponse,
  type CardanoEscrowRecord,
  type ContractBlueprintsResponse,
  type PolicyRecord,
  type ProviderInfo,
} from '../lib/claim-api';
import {
  cardanoService,
  hasBlockfrostConfigured,
  resolveEscrowScriptAddress,
} from '../lib/cardano-service';
import { laceWalletService } from '../lib/lace-wallet';
import {
  deployClaimVerifier,
  fetchMidnightLedgerSnapshot,
  type MidnightLedgerSnapshot,
  type MidnightProvingMode,
} from '../lib/midnight-service';
import {
  Building2,
  CheckCircle,
  Coins,
  ExternalLink,
  Eye,
  Hospital,
  Loader2,
  LockKeyhole,
  PlusCircle,
  RefreshCw,
  Rocket,
  RotateCcw,
  Shield,
  UserCheck,
} from 'lucide-react';

type RoleTab = 'insurer' | 'hospital' | 'patient' | 'auditor';

const PATIENT_LIST = [
  { id: 'PATIENT_001', name: 'John Doe' },
  { id: 'PATIENT_002', name: 'Jane Smith' },
  { id: 'PATIENT_003', name: 'Bob Johnson' },
];

const RolePortals: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('role') as RoleTab) || 'insurer';
  const [activeTab, setActiveTab] = useState<RoleTab>(
    ['insurer', 'hospital', 'patient', 'auditor'].includes(initialTab) ? initialTab : 'insurer',
  );

  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [selectedPatient, setSelectedPatient] = useState('PATIENT_001');
  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [audit, setAudit] = useState<AuditFeedResponse>({ claims: [], events: [] });
  const [escrows, setEscrows] = useState<CardanoEscrowRecord[]>([]);
  const [blueprints, setBlueprints] = useState<ContractBlueprintsResponse | null>(null);
  const [activeContract, setActiveContract] = useState<ActiveMidnightContractResponse | null>(null);
  const [ledgerSnapshot, setLedgerSnapshot] = useState<MidnightLedgerSnapshot | null>(null);
  const [provingMode, setProvingMode] = useState<MidnightProvingMode>('lace');
  const [isDeployingMidnight, setIsDeployingMidnight] = useState(false);
  const [lockingPolicyId, setLockingPolicyId] = useState<string | null>(null);
  const [isLockingEscrow, setIsLockingEscrow] = useState(false);
  const [refundingEscrowId, setRefundingEscrowId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Insurer new policy form
  const [newPolicyPatient, setNewPolicyPatient] = useState('PATIENT_001');
  const [newPolicyTier, setNewPolicyTier] = useState('Executive Cashless');
  const [newPolicyLimit, setNewPolicyLimit] = useState('600000');

  // Insurer new Cardano escrow form
  const [escrowProviderId, setEscrowProviderId] = useState('HOSPITAL_001');
  const [escrowPolicyId, setEscrowPolicyId] = useState('POL-SL-2048');
  const [escrowMaxAda, setEscrowMaxAda] = useState('25');
  const [escrowDeadlineHours, setEscrowDeadlineHours] = useState('24');

  const blockfrostReady = hasBlockfrostConfigured();
  const escrowBlueprint = blueprints?.cardano.validators.find((v) => v.title === 'claim_escrow.claim_escrow.spend');
  const policyBlueprint = blueprints?.cardano.validators.find((v) => v.title === 'policy_nft.policy_nft.spend');

  const envContractAddress = ((import.meta.env.VITE_MIDNIGHT_CONTRACT_ADDRESS as string) || '').trim() || null;
  const resolvedMidnightContractAddress =
    envContractAddress || activeContract?.contractAddress || claimAPI.getWalletInfo().contractAddress || null;

  const refreshAll = useCallback(async () => {
    setErrorMessage('');
    try {
      const [
        loadedPolicies,
        loadedProviders,
        loadedConsents,
        loadedAudit,
        loadedBlueprints,
        loadedActive,
        loadedEscrows,
      ] = await Promise.all([
        claimAPI.getPolicies(),
        claimAPI.getProviders(),
        claimAPI.getConsents(selectedPatient),
        claimAPI.getAuditFeed(),
        claimAPI.getContractBlueprints().catch(() => null),
        claimAPI.getActiveMidnightContract().catch(() => null),
        claimAPI.getCardanoEscrows().catch(() => []),
      ]);
      setPolicies(loadedPolicies);
      setProviders(loadedProviders);
      setConsents(loadedConsents.providers);
      setAudit(loadedAudit);
      setBlueprints(loadedBlueprints);
      setActiveContract(loadedActive);
      setEscrows(loadedEscrows);
      setNowMs(Date.now());

      const targetAddr =
        envContractAddress || loadedActive?.contractAddress || claimAPI.getWalletInfo().contractAddress || null;
      const connectedApi = laceWalletService.getConnectedApi();
      if (targetAddr && connectedApi) {
        const snapshot = await fetchMidnightLedgerSnapshot(connectedApi, targetAddr);
        setLedgerSnapshot(snapshot);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to reach Express bridge on :3001.');
    }
  }, [envContractAddress, selectedPatient]);

  useEffect(() => {
    let active = true;
    Promise.all([
      claimAPI.getPolicies(),
      claimAPI.getProviders(),
      claimAPI.getConsents(selectedPatient),
      claimAPI.getAuditFeed(),
      claimAPI.getContractBlueprints().catch(() => null),
      claimAPI.getActiveMidnightContract().catch(() => null),
      claimAPI.getCardanoEscrows().catch(() => []),
    ])
      .then(
        ([
          loadedPolicies,
          loadedProviders,
          loadedConsents,
          loadedAudit,
          loadedBlueprints,
          loadedActive,
          loadedEscrows,
        ]) => {
          if (!active) return;
          setPolicies(loadedPolicies);
          setProviders(loadedProviders);
          setConsents(loadedConsents.providers);
          setAudit(loadedAudit);
          setBlueprints(loadedBlueprints);
          setActiveContract(loadedActive);
          setEscrows(loadedEscrows);
        },
      )
      .catch((err) => {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Unable to reach Express bridge on :3001.');
        }
      });
    return () => {
      active = false;
    };
  }, [selectedPatient]);

  const switchTab = (tab: RoleTab) => {
    setActiveTab(tab);
    setSearchParams({ role: tab });
    setStatusMessage('');
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage('');
    setErrorMessage('');
    try {
      const patient = PATIENT_LIST.find((p) => p.id === newPolicyPatient);
      const created = await claimAPI.savePolicy({
        patientId: newPolicyPatient,
        patientName: patient?.name || newPolicyPatient,
        tier: newPolicyTier,
        coverageLimit: Number.parseFloat(newPolicyLimit),
      });
      setStatusMessage(`Saved policy ${created.id} with LKR ${created.coverageLimit.toLocaleString()} limit.`);
      await refreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save policy');
    }
  };

  const handleToggleConsent = async (providerId: string, nextGranted: boolean) => {
    setStatusMessage('');
    setErrorMessage('');
    try {
      const res = await claimAPI.setConsent(selectedPatient, providerId, nextGranted);
      setConsents(res.providers);
      setStatusMessage(
        `${nextGranted ? 'Granted' : 'Revoked'} data-sharing consent for ${providerId} (${selectedPatient}).`,
      );
      const updatedAudit = await claimAPI.getAuditFeed();
      setAudit(updatedAudit);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update consent');
    }
  };

  const handleDeployMidnightContract = async () => {
    setIsDeployingMidnight(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      let connectedApi = laceWalletService.getConnectedApi();
      if (!connectedApi) {
        await laceWalletService.connect();
        connectedApi = laceWalletService.getConnectedApi();
      }
      if (!connectedApi) {
        throw new Error('Connect Midnight Lace wallet to deploy the Compact contract on-chain.');
      }

      const deployed = await deployClaimVerifier(connectedApi, { provingMode });
      await claimAPI.deployContract({
        contractAddress: deployed.contractAddress,
        txHash: deployed.txHash,
        blockHeight: deployed.blockHeight,
        networkId: deployed.networkId,
        mode: 'midnight-onchain',
      });
      setStatusMessage(
        `Deployed claim_verifier to Midnight (${deployed.networkId}) at ${deployed.contractAddress} (Tx: ${deployed.txHash.slice(0, 14)}…).`,
      );
      await refreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to deploy claim_verifier contract to Midnight.');
    } finally {
      setIsDeployingMidnight(false);
    }
  };

  const handleLockPolicyOnCardano = async (policy: PolicyRecord) => {
    if (!policyBlueprint) {
      setErrorMessage('Cardano policy_nft blueprint is not loaded.');
      return;
    }
    setLockingPolicyId(policy.id);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const lockRes = await cardanoService.lockPolicyOnCardano({
        policyCompiledCode: policyBlueprint.compiledCode,
        policyId: policy.id,
        coverageLimitLkr: policy.coverageLimit,
        remainingCoverageLkr: policy.remainingCoverage,
      });
      await claimAPI.recordPolicyCardanoUtxo(policy.id, {
        txHash: lockRes.txHash,
        outputIndex: lockRes.outputIndex,
        scriptAddress: lockRes.scriptAddress,
        insurerPkh: lockRes.insurerPkh,
        policyHash: lockRes.policyHash,
        coverageLimitUnits: lockRes.coverageLimitUnits,
        remainingCoverageUnits: lockRes.remainingCoverageUnits,
        active: lockRes.active,
      });
      setStatusMessage(`Locked policy ${policy.id} on Cardano Preprod (Tx: ${lockRes.txHash.slice(0, 14)}…).`);
      await refreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to lock policy UTxO on Cardano.');
    } finally {
      setLockingPolicyId(null);
    }
  };

  const handleLockEscrowOnCardano = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escrowBlueprint) {
      setErrorMessage('Cardano claim_escrow blueprint is not loaded.');
      return;
    }
    const provider = providers.find((p) => p.id === escrowProviderId);
    if (!provider) {
      setErrorMessage('Select a valid hospital provider.');
      return;
    }
    setIsLockingEscrow(true);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const maxAda = Number.parseFloat(escrowMaxAda);
      const hours = Number.parseFloat(escrowDeadlineHours);
      const locked = await cardanoService.lockEscrowOnCardano({
        escrowCompiledCode: escrowBlueprint.compiledCode,
        hospitalAddress: provider.cardanoAddress,
        policyId: escrowPolicyId,
        maxPayoutAda: maxAda,
        deadlineHours: hours,
      });
      await claimAPI.recordCardanoEscrow({
        txHash: locked.txHash,
        outputIndex: locked.outputIndex,
        scriptAddress: locked.scriptAddress,
        providerId: provider.id,
        policyId: escrowPolicyId || null,
        hospitalAddress: locked.hospitalAddress,
        insurerAddress: locked.insurerAddress,
        insurerPkh: locked.insurerPkh,
        hospitalPkh: locked.hospitalPkh,
        maxPayoutLovelace: locked.maxPayoutLovelace,
        deadlinePosix: locked.deadlinePosix,
      });
      setStatusMessage(
        `Locked ${maxAda} tADA into claim_escrow for ${provider.name} (Tx: ${locked.txHash.slice(0, 14)}…).`,
      );
      await refreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to lock escrow UTxO on Cardano.');
    } finally {
      setIsLockingEscrow(false);
    }
  };

  const handleRefundEscrow = async (escrow: CardanoEscrowRecord) => {
    if (!escrowBlueprint) {
      setErrorMessage('Cardano claim_escrow blueprint is not loaded.');
      return;
    }
    setRefundingEscrowId(escrow.id);
    setStatusMessage('');
    setErrorMessage('');
    try {
      const refunded = await cardanoService.refundExpiredEscrowOnCardano({
        escrowCompiledCode: escrowBlueprint.compiledCode,
        escrowUtxo: escrow,
      });
      await claimAPI.recordEscrowRefund(escrow.id, refunded.txHash);
      setStatusMessage(`Refunded expired escrow ${escrow.id} (Tx: ${refunded.txHash.slice(0, 14)}…).`);
      await refreshAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to refund expired escrow.');
    } finally {
      setRefundingEscrowId(null);
    }
  };

  const renderBlueprints = (allowDeploy: boolean) => {
    if (!blueprints) return null;
    return (
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">
              Cardano Aiken Plutus {blueprints.cardano.plutusVersion || 'V3'} Blueprint
            </CardTitle>
            <CardDescription>
              {blueprints.cardano.compiled
                ? `Compiled with ${blueprints.cardano.compiler?.name || 'Aiken'} ${blueprints.cardano.compiler?.version || ''}`
                : 'Run pnpm contracts:cardano:build to compile validators'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {blueprints.cardano.validators.map((v) => (
              <div key={v.title} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="font-mono font-bold text-slate-900">{v.title}</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-600">Script Hash: {v.hash}</p>
                <p className="mt-0.5 break-all font-mono text-[11px] text-teal-800">
                  Preprod Address: {resolveEscrowScriptAddress(v.compiledCode, 0)}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">Midnight Compact ZK Contract</CardTitle>
            <CardDescription>
              {blueprints.midnight.compiled
                ? `Compact ${blueprints.midnight.compilerVersion} (lang ${blueprints.midnight.languageVersion}, runtime ${blueprints.midnight.runtimeVersion})`
                : 'Run pnpm contracts:midnight:build to compile circuits'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-indigo-200 bg-[#EEF2FF] p-3">
              <p className="font-semibold text-indigo-950">Active On-Chain Contract Address</p>
              <p className="mt-0.5 break-all font-mono text-indigo-900">
                {resolvedMidnightContractAddress || 'Not deployed yet (deploy below or set VITE_MIDNIGHT_CONTRACT_ADDRESS)'}
              </p>
              {ledgerSnapshot && (
                <p className="mt-1 font-mono text-[11px] text-indigo-700">
                  On-chain verified claims: {ledgerSnapshot.verifiedClaimsCount} · Spent nullifiers:{' '}
                  {ledgerSnapshot.spentNullifiersCount}
                </p>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">Exported Circuits & Private Witnesses</p>
              <p className="mt-0.5 font-mono text-slate-700">
                Circuits: {blueprints.midnight.circuits.join(', ') || 'None'}
              </p>
              <p className="mt-0.5 font-mono text-slate-600">
                Witnesses: {blueprints.midnight.witnesses.join(', ') || 'None'}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="font-semibold text-slate-900">Ledger State</p>
              <p className="mt-0.5 font-mono text-slate-600">
                {blueprints.midnight.ledger.map((l) => `${l.name}:${l.storage}`).join(', ') || 'None'}
              </p>
            </div>
            {allowDeploy && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="deployProver" className="text-xs text-slate-600">
                    Proving Provider
                  </Label>
                  <select
                    id="deployProver"
                    value={provingMode}
                    onChange={(e) => setProvingMode(e.target.value as MidnightProvingMode)}
                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  >
                    <option value="lace">Lace DApp Prover</option>
                    <option value="proof-server">Local Proof Server (:6300)</option>
                  </select>
                </div>
                <Button
                  type="button"
                  onClick={handleDeployMidnightContract}
                  disabled={isDeployingMidnight || !laceWalletService.isAvailable()}
                  className="w-full bg-[#4338CA] text-white hover:bg-indigo-800"
                >
                  {isDeployingMidnight ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Deploying via Midnight Lace...
                    </>
                  ) : (
                    <>
                      <Rocket className="mr-2 h-4 w-4" />
                      Deploy claim_verifier on Midnight
                    </>
                  )}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  };

  const tabs: Array<{ id: RoleTab; label: string; icon: typeof Shield }> = [
    { id: 'insurer', label: 'Insurer Setup', icon: Building2 },
    { id: 'hospital', label: 'Hospital Providers', icon: Hospital },
    { id: 'patient', label: 'Patient Consent', icon: UserCheck },
    { id: 'auditor', label: 'Public Auditor', icon: Eye },
  ];

  return (
    <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-8 text-[#0F172A]">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Role Portals</h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage insurance coverage limits, hospital settlement addresses, patient consent, and pseudonymous audit logs.
            </p>
          </div>
          <Button onClick={refreshAll} variant="outline" size="sm" className="border-slate-300 bg-white">
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Sync Bridge State
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <Button
                key={tab.id}
                variant={isActive ? 'default' : 'outline'}
                onClick={() => switchTab(tab.id)}
                className={isActive ? 'bg-[#0F172A] text-white' : 'border-slate-300 bg-white text-slate-700'}
              >
                <Icon className="mr-2 h-4 w-4" />
                {tab.label}
              </Button>
            );
          })}
        </div>

        {statusMessage && (
          <Alert className="border-teal-200 bg-[#F0FDFA]">
            <CheckCircle className="h-4 w-4 text-[#0D9488]" />
            <AlertDescription className="text-teal-900">{statusMessage}</AlertDescription>
          </Alert>
        )}
        {errorMessage && (
          <Alert className="border-red-200 bg-red-50">
            <AlertDescription className="text-red-800">{errorMessage}</AlertDescription>
          </Alert>
        )}

        {activeTab === 'insurer' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <Card className="border-slate-200 bg-white shadow-sm lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-lg">Active Insurance Policies</CardTitle>
                <CardDescription>Remaining coverage automatically decrements when claims verify.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {policies.map((policy) => (
                  <div
                    key={policy.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold">{policy.id}</span>
                        <Badge className="border border-teal-200 bg-[#F0FDFA] text-teal-800">{policy.status}</Badge>
                        {policy.cardanoUtxo && (
                          <Badge className="border border-blue-200 bg-blue-50 text-blue-800">
                            On-Chain UTxO ({policy.cardanoUtxo.txHash.slice(0, 8)}…#{policy.cardanoUtxo.outputIndex})
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {policy.patientName} ({policy.patientId}) · {policy.tier}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-2 font-mono text-xs">
                      <div className="text-right">
                        <p className="font-bold text-slate-900">
                          Remaining: LKR {policy.remainingCoverage.toLocaleString()}
                        </p>
                        <p className="text-slate-500">Limit: LKR {policy.coverageLimit.toLocaleString()}</p>
                      </div>
                      {!policy.cardanoUtxo && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={!blockfrostReady || !policyBlueprint || lockingPolicyId === policy.id}
                          onClick={() => handleLockPolicyOnCardano(policy)}
                          className="border-blue-200 bg-white text-blue-800 hover:bg-blue-50"
                        >
                          {lockingPolicyId === policy.id ? (
                            <>
                              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                              Locking...
                            </>
                          ) : (
                            <>
                              <Coins className="mr-1.5 h-3.5 w-3.5" />
                              Lock Policy State on Cardano
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white shadow-sm lg:col-span-3">
              <CardHeader>
                <CardTitle className="flex items-center text-lg">
                  <Coins className="mr-2 h-5 w-5 text-[#0D9488]" />
                  Cardano Plutus V3 Escrow Pool (`claim_escrow.ak`)
                </CardTitle>
                <CardDescription>
                  {blockfrostReady
                    ? 'Lock Preprod tADA into claim_escrow for hospital payouts, or refund expired escrows.'
                    : 'Set VITE_BLOCKFROST_API_KEY in web/.env to enable Plutus V3 UTxO locking and spending.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <form onSubmit={handleLockEscrowOnCardano} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <p className="font-semibold text-slate-900">Lock New Escrow UTxO</p>
                  <div>
                    <Label htmlFor="escrowProvider">Hospital Recipient</Label>
                    <select
                      id="escrowProvider"
                      value={escrowProviderId}
                      onChange={(e) => setEscrowProviderId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="escrowPolicy">Policy Reference</Label>
                    <select
                      id="escrowPolicy"
                      value={escrowPolicyId}
                      onChange={(e) => setEscrowPolicyId(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      {policies.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.id} ({p.patientName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label htmlFor="escrowMaxAda">Max Payout (tADA)</Label>
                      <Input
                        id="escrowMaxAda"
                        type="number"
                        min="2"
                        step="1"
                        value={escrowMaxAda}
                        onChange={(e) => setEscrowMaxAda(e.target.value)}
                        className="mt-1 bg-white font-mono"
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="escrowDeadline">Deadline (Hours)</Label>
                      <Input
                        id="escrowDeadline"
                        type="number"
                        min="1"
                        step="1"
                        value={escrowDeadlineHours}
                        onChange={(e) => setEscrowDeadlineHours(e.target.value)}
                        className="mt-1 bg-white font-mono"
                        required
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={!blockfrostReady || !escrowBlueprint || isLockingEscrow}
                    className="w-full bg-[#0D9488] text-white hover:bg-[#0F766E]"
                  >
                    {isLockingEscrow ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Locking in Lace...
                      </>
                    ) : (
                      <>
                        <Coins className="mr-2 h-4 w-4" />
                        Lock {escrowMaxAda} tADA Escrow
                      </>
                    )}
                  </Button>
                </form>

                <div className="space-y-2.5 lg:col-span-2">
                  {escrows.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                      No Cardano escrow UTxOs locked yet. ClaimVerifier will fall back to direct Lace transfers until an
                      escrow is locked.
                    </p>
                  ) : (
                    escrows.map((esc) => {
                      const isExpired = esc.status === 'LOCKED' && nowMs > esc.deadlinePosix;
                      return (
                        <div
                          key={esc.id}
                          className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs sm:flex-row sm:items-center"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold">{esc.id}</span>
                              <Badge
                                className={
                                  esc.status === 'LOCKED'
                                    ? 'border border-teal-200 bg-[#F0FDFA] text-teal-800'
                                    : 'border border-slate-200 bg-white text-slate-700'
                                }
                              >
                                {esc.status}
                              </Badge>
                              {esc.policyId && <span className="font-mono text-slate-600">{esc.policyId}</span>}
                            </div>
                            <p className="text-slate-700">
                              {esc.providerName} · Cap:{' '}
                              <span className="font-mono font-semibold">
                                {(esc.maxPayoutLovelace / 1_000_000).toFixed(2)} tADA
                              </span>
                            </p>
                            <p className="break-all font-mono text-[11px] text-slate-500">
                              UTxO: {esc.txHash.slice(0, 14)}…#{esc.outputIndex} · Deadline:{' '}
                              {new Date(esc.deadlinePosix).toLocaleString()}
                            </p>
                          </div>
                          {isExpired && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!blockfrostReady || refundingEscrowId === esc.id}
                              onClick={() => handleRefundEscrow(esc)}
                              className="border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                            >
                              {refundingEscrowId === esc.id ? (
                                <>
                                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                                  Refunding...
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                                  Refund Expired
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>

            {renderBlueprints(true)}

            <Card className="border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-base">
                  <PlusCircle className="mr-2 h-4 w-4 text-[#0D9488]" />
                  Issue Policy
                </CardTitle>
                <CardDescription>Create a new patient policy limit.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSavePolicy} className="space-y-4">
                  <div>
                    <Label htmlFor="policyPatient">Patient</Label>
                    <select
                      id="policyPatient"
                      value={newPolicyPatient}
                      onChange={(e) => setNewPolicyPatient(e.target.value)}
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {PATIENT_LIST.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="policyTier">Policy Tier</Label>
                    <Input
                      id="policyTier"
                      value={newPolicyTier}
                      onChange={(e) => setNewPolicyTier(e.target.value)}
                      className="mt-1.5"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="policyLimit">Coverage Limit (LKR)</Label>
                    <Input
                      id="policyLimit"
                      type="number"
                      min="1000"
                      value={newPolicyLimit}
                      onChange={(e) => setNewPolicyLimit(e.target.value)}
                      className="mt-1.5 font-mono"
                      required
                    />
                  </div>
                  <Button type="submit" className="w-full bg-[#0D9488] text-white hover:bg-[#0F766E]">
                    Save Policy
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'hospital' && (
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">Registered Healthcare Providers</CardTitle>
                <CardDescription>
                  Verified claims settle Cardano Preprod tADA payouts directly to the selected hospital address.
                </CardDescription>
              </div>
              <Button onClick={() => navigate('/verify')} className="bg-[#0D9488] text-white hover:bg-[#0F766E]">
                Submit New Claim
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {providers.map((provider) => (
                <div
                  key={provider.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {provider.name}{' '}
                      <span className="ml-1 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium">
                        {provider.type}
                      </span>
                    </p>
                    <p className="mt-1 font-mono text-xs text-slate-500">{provider.id}</p>
                  </div>
                  <p className="max-w-md truncate font-mono text-xs text-teal-800">{provider.cardanoAddress}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {activeTab === 'patient' && (
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">Patient Data-Sharing Consent</CardTitle>
              <CardDescription>
                Revoking consent for a hospital blocks new claim submissions for that provider.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="max-w-xs">
                <Label htmlFor="consentPatient">Select Patient</Label>
                <select
                  id="consentPatient"
                  value={selectedPatient}
                  onChange={(e) => setSelectedPatient(e.target.value)}
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {PATIENT_LIST.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2.5">
                {providers.map((provider) => {
                  const isGranted = consents[provider.id] !== false;
                  return (
                    <div
                      key={provider.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="font-semibold">{provider.name}</p>
                        <p className="text-xs text-slate-500">
                          Status: {isGranted ? 'Authorized to submit ZK claims' : 'Revoked (submissions blocked)'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant={isGranted ? 'outline' : 'default'}
                        onClick={() => handleToggleConsent(provider.id, !isGranted)}
                        className={
                          isGranted
                            ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                            : 'bg-[#0D9488] text-white hover:bg-[#0F766E]'
                        }
                      >
                        {isGranted ? 'Revoke Consent' : 'Grant Consent'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'auditor' && (
          <div className="space-y-6">
            <Card className="border-indigo-200 bg-[#EEF2FF] shadow-sm">
              <CardContent className="flex items-center gap-3 pt-4 pb-4 text-xs text-indigo-950">
                <LockKeyhole className="h-5 w-5 shrink-0 text-[#4338CA]" />
                <span>
                  Public Auditor View exposes only pseudonymous Claim IDs, Midnight ZK proof hashes, nullifiers, and
                  Cardano settlement links—patient diagnoses, names, and amounts remain hidden.
                </span>
              </CardContent>
            </Card>

            {renderBlueprints(false)}

            <Card className="border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">Pseudonymous Verification & Settlement Ledger</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {audit.claims.length === 0 ? (
                  <p className="py-6 text-center text-slate-500">No verified claims recorded yet.</p>
                ) : (
                  audit.claims.map((c) => (
                    <div key={c.claimId} className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold">{c.claimId}</span>
                        <div className="flex items-center gap-2">
                          {c.proofMode === 'midnight-onchain' && (
                            <Badge className="border border-indigo-200 bg-[#EEF2FF] text-indigo-800">
                              Midnight On-Chain
                            </Badge>
                          )}
                          {c.settlementMode && (
                            <Badge className="border border-blue-200 bg-blue-50 text-blue-800">
                              {c.settlementMode === 'plutus-v3-escrow' ? 'Plutus V3 Escrow' : 'Direct Transfer'}
                            </Badge>
                          )}
                          <Badge className="border border-teal-200 bg-[#F0FDFA] text-teal-800">{c.status}</Badge>
                        </div>
                      </div>
                      <p className="break-all font-mono text-slate-600">ZK Hash: {c.verificationHash}</p>
                      {c.nullifier && <p className="break-all font-mono text-indigo-800">Nullifier: {c.nullifier}</p>}
                      {c.midnightTxHash && (
                        <p className="break-all font-mono text-slate-700">Midnight Tx: {c.midnightTxHash}</p>
                      )}
                      {c.settlementExplorerUrl && (
                        <a
                          href={c.settlementExplorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center font-semibold text-[#0D9488] underline"
                        >
                          CardanoScan Settlement Tx <ExternalLink className="ml-1 h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
};

export default RolePortals;
