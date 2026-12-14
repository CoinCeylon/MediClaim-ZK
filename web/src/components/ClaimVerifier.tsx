import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Alert, AlertDescription } from './ui/alert';
import {
  ClaimApiError,
  claimAPI,
  type CardanoEscrowRecord,
  type ClaimVerificationResponse,
  type ContractBlueprintsResponse,
  type PolicyRecord,
  type ProviderInfo,
} from '../lib/claim-api';
import {
  calculateSettlementAda,
  cardanoService,
  hasBlockfrostConfigured,
  type CardanoSettlementResult,
} from '../lib/cardano-service';
import { hashFileSha256, sha256Hex } from '../lib/crypto-utils';
import { laceWalletService } from '../lib/lace-wallet';
import { proveAndSubmitClaim, type MidnightProvingMode } from '../lib/midnight-service';
import {
  Shield,
  CheckCircle,
  XCircle,
  Clock,
  DollarSign,
  User,
  Building,
  Calendar,
  FileText,
  Loader2,
  Zap,
  AlertCircle,
  ExternalLink,
  Coins,
  Upload,
  Fingerprint,
} from 'lucide-react';

interface ClaimVerifierProps {
  walletAddress: string;
}

interface ClaimFormData {
  claimType: number;
  amount: string;
  serviceDate: string;
  providerId: string;
  patientId: string;
  policyId: string;
  description: string;
  metadata: string;
}

const CLAIM_TYPES = [
  { value: 0, label: 'Medical Invoice' },
  { value: 1, label: 'Prescription Drug' },
  { value: 2, label: 'Dental Procedure' },
  { value: 3, label: 'Vision Care' },
  { value: 4, label: 'Emergency Room' },
];

const FALLBACK_PROVIDERS: ProviderInfo[] = [
  {
    id: 'HOSPITAL_001',
    name: 'City General Hospital',
    type: 'Hospital',
    cardanoAddress:
      'addr_test1qra396ncduulez9jyv4g32xau6mvh4r5w66a69eq9y37r0rnnhnegjd47hqahw6hdpvtf5latv9u9hr54n6x9r4zvd2qxz863f',
  },
  {
    id: 'CLINIC_002',
    name: 'Family Health Clinic',
    type: 'Clinic',
    cardanoAddress:
      'addr_test1qr0xsrnrzhfzhulpaslnxdna9xmyqv0x98t7m7uu5d0zhv47fq6xg0h9mv6met56shm2lf8zt80ye7x35lw4lg8sj9cs79qfwv',
  },
  {
    id: 'PHARMACY_003',
    name: 'MediCare Pharmacy',
    type: 'Pharmacy',
    cardanoAddress:
      'addr_test1qzeumcx5qn64yc3j3vmgjk4jcg0p66jkcmyagwflcqj2dsu4e3xcww0wvz27w3k5203vmt8jxwsv08exrpnw0ek7k20qrkyn3r',
  },
  {
    id: 'DENTIST_004',
    name: 'Smile Dental Care',
    type: 'Dental',
    cardanoAddress:
      'addr_test1qp03c6fpf6pcgvtd386q6drygka37pe62k8gmkdw6l9lyym0nvp5xcx2gg5k65p9w726j6a6x97qa6cl6wfpmakq6h8qz3c3kl',
  },
  {
    id: 'EYE_CARE_005',
    name: 'Vision Plus Center',
    type: 'Vision',
    cardanoAddress:
      'addr_test1qrvwl398ajyct5dmt2afcwm7qpdmw0d9w5t8fe5sdkmhyfkyaa0fvq30spnjrfprll3h8nm5dq2j9yhtevtre2kv3m6qur74uy',
  },
];

const SAMPLE_PATIENTS = [
  { id: 'PATIENT_001', name: 'John Doe', age: 45 },
  { id: 'PATIENT_002', name: 'Jane Smith', age: 32 },
  { id: 'PATIENT_003', name: 'Bob Johnson', age: 58 },
];

const ClaimVerifier: React.FC<ClaimVerifierProps> = ({ walletAddress }) => {
  const navigate = useNavigate();

  const [providers, setProviders] = useState<ProviderInfo[]>(FALLBACK_PROVIDERS);
  const [policies, setPolicies] = useState<PolicyRecord[]>([]);
  const [formData, setFormData] = useState<ClaimFormData>({
    claimType: 0,
    amount: '',
    serviceDate: '',
    providerId: '',
    patientId: '',
    policyId: '',
    description: '',
    metadata: '',
  });

  const [documentName, setDocumentName] = useState<string>('');
  const [documentHash, setDocumentHash] = useState<string>('');
  const [activeMidnightContract, setActiveMidnightContract] = useState<string | null>(() => {
    const envAddr = ((import.meta.env.VITE_MIDNIGHT_CONTRACT_ADDRESS as string) || '').trim();
    return envAddr || claimAPI.getWalletInfo().contractAddress || null;
  });
  const [provingMode, setProvingMode] = useState<MidnightProvingMode>('lace');
  const [verificationStage, setVerificationStage] = useState<string>(
    'Checking patient consent, spent nullifier, policy limit, and generating Midnight commitment.',
  );
  const [verificationResult, setVerificationResult] = useState<ClaimVerificationResponse | null>(null);
  const [duplicateInfo, setDuplicateInfo] = useState<{ nullifier?: string; existingClaimId?: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState<'form' | 'verifying' | 'result'>('form');

  const [isSettling, setIsSettling] = useState(false);
  const [settlementResult, setSettlementResult] = useState<CardanoSettlementResult | null>(null);
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [lockedEscrows, setLockedEscrows] = useState<CardanoEscrowRecord[]>([]);
  const [cardanoBlueprints, setCardanoBlueprints] = useState<ContractBlueprintsResponse['cardano'] | null>(null);
  const [preferDirectTransfer, setPreferDirectTransfer] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const envAddr = ((import.meta.env.VITE_MIDNIGHT_CONTRACT_ADDRESS as string) || '').trim();
    Promise.all([
      claimAPI.getProviders(),
      claimAPI.getPolicies(),
      claimAPI.getActiveMidnightContract().catch(() => null),
      claimAPI.getCardanoEscrows({ status: 'LOCKED' }).catch(() => []),
      claimAPI.getContractBlueprints().catch(() => null),
    ])
      .then(([loadedProviders, loadedPolicies, activeContract, loadedEscrows, blueprints]) => {
        if (!active) return;
        if (loadedProviders.length > 0) setProviders(loadedProviders);
        setPolicies(loadedPolicies);
        setLockedEscrows(loadedEscrows);
        if (blueprints?.cardano) setCardanoBlueprints(blueprints.cardano);
        const resolved = envAddr || activeContract?.contractAddress || claimAPI.getWalletInfo().contractAddress || null;
        if (resolved) setActiveMidnightContract(resolved);
      })
      .catch(() => {
        // Use fallback providers when backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedProvider = providers.find((p) => p.id === formData.providerId);
  const activePolicy =
    policies.find((p) => p.id === formData.policyId) ||
    policies.find((p) => p.patientId === formData.patientId && p.status === 'ACTIVE');

  const handleInputChange = <K extends keyof ClaimFormData>(field: K, value: ClaimFormData[K]) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const hash = await hashFileSha256(file);
    setDocumentName(file.name);
    setDocumentHash(hash);
  };

  const generateSampleData = async () => {
    const sampleProvider = providers[Math.floor(Math.random() * providers.length)];
    const samplePatient = SAMPLE_PATIENTS[Math.floor(Math.random() * SAMPLE_PATIENTS.length)];
    const matchingPolicy = policies.find((p) => p.patientId === samplePatient.id);
    const sampleAmount = (Math.random() * 15000 + 2500).toFixed(2);
    const serviceDate = new Date(Date.now() - Math.random() * 20 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const claimType = Math.floor(Math.random() * 5);

    const sampleDocHash = await sha256Hex(
      `sample-medical-report:${samplePatient.id}:${sampleProvider.id}:${serviceDate}:${sampleAmount}`,
    );

    setFormData({
      claimType,
      amount: sampleAmount,
      serviceDate,
      providerId: sampleProvider.id,
      patientId: samplePatient.id,
      policyId: matchingPolicy?.id || '',
      description: `${CLAIM_TYPES[claimType].label} for ${samplePatient.name}`,
      metadata: `Attested off-chain record (${sampleProvider.type})`,
    });
    setDocumentName('sample-discharge-summary.pdf (client-hashed)');
    setDocumentHash(sampleDocHash);
    setError(null);
    setDuplicateInfo(null);
    setVerificationResult(null);
    setSettlementResult(null);
    setSettlementError(null);
  };

  const connectedLaceApi = laceWalletService.getConnectedApi();
  const canUseLiveMidnight = Boolean(connectedLaceApi && activeMidnightContract);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.amount || !formData.serviceDate || !formData.providerId || !formData.patientId) {
      setError('Please fill in all required fields');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setDuplicateInfo(null);
    setSettlementResult(null);
    setSettlementError(null);
    setVerificationStage(
      canUseLiveMidnight
        ? 'Fetching ZK prover key & generating Midnight zero-knowledge proof via Lace...'
        : 'Checking patient consent, spent nullifier, policy limit, and generating Midnight commitment.',
    );
    setCurrentStep('verifying');

    try {
      const numericLkr = Number.parseFloat(formData.amount);
      if (!Number.isFinite(numericLkr) || numericLkr <= 0) {
        throw new Error('Claim amount must be greater than 0.');
      }

      const attestationSignature = await sha256Hex(
        `hospital-attestation:${formData.providerId}:${formData.patientId}:${numericLkr}:${formData.serviceDate}:${documentHash || 'none'}`,
      );

      const remainingCoverageLkr = activePolicy ? activePolicy.remainingCoverage : 500000;
      let midnightProofPayload:
        | {
            contractAddress: string;
            txHash: string;
            blockHeight: string;
            commitment: string;
            nullifier: string;
            networkId: string;
          }
        | undefined;

      if (connectedLaceApi && activeMidnightContract && numericLkr <= remainingCoverageLkr) {
        const consentRes = await claimAPI.getConsents(formData.patientId).catch(() => null);
        if (consentRes && consentRes.providers[formData.providerId] === false) {
          throw new Error(
            `Patient ${formData.patientId} has revoked data-sharing consent for ${selectedProvider?.name || formData.providerId}.`,
          );
        }

        setVerificationStage('Generating verifyClaim ZK proof and balancing transaction in Midnight Lace...');
        const claimIdHint = `CLM-${formData.patientId}-${formData.providerId}-${formData.serviceDate}-${Date.now()}`;
        const onChain = await proveAndSubmitClaim(
          connectedLaceApi,
          activeMidnightContract,
          {
            claimIdHint,
            patientId: formData.patientId,
            providerId: formData.providerId,
            serviceDate: formData.serviceDate,
            claimType: formData.claimType,
            amountLkr: numericLkr,
            policyRemainingCoverageLkr: remainingCoverageLkr,
            documentHash: documentHash || undefined,
            attestationSignature,
            privateNotes: formData.metadata || formData.description,
            walletAddress,
          },
          { provingMode },
        );

        midnightProofPayload = {
          contractAddress: onChain.contractAddress,
          txHash: onChain.txHash,
          blockHeight: onChain.blockHeight,
          commitment: onChain.commitmentHex,
          nullifier: onChain.nullifierHex,
          networkId: onChain.networkId,
        };
        setVerificationStage('Recording public Midnight ZK receipt & deducting policy limit on Express bridge...');
      }

      const result = await claimAPI.verifyClaim({
        claimType: formData.claimType,
        amount: numericLkr.toString(),
        serviceDate: formData.serviceDate,
        providerId: formData.providerId,
        patientId: formData.patientId,
        policyId: activePolicy?.id,
        description: formData.description,
        metadata: formData.metadata,
        documentHash: documentHash || undefined,
        attestationSignature,
        walletAddress,
        contractAddress: activeMidnightContract || undefined,
        midnightProof: midnightProofPayload,
      });

      setVerificationResult(result);
      setNowMs(Date.now());
      setCurrentStep('result');
      const updatedPolicies = await claimAPI.getPolicies().catch(() => []);
      if (updatedPolicies.length > 0) setPolicies(updatedPolicies);
    } catch (err) {
      if (err instanceof ClaimApiError && err.duplicateBlocked) {
        setDuplicateInfo({ nullifier: err.nullifier, existingClaimId: err.existingClaimId });
      }
      setError(err instanceof Error ? err.message : 'Verification failed. Please try again.');
      setCurrentStep('form');
    } finally {
      setIsSubmitting(false);
    }
  };

  const settledAmountAda = calculateSettlementAda(Number.parseFloat(formData.amount));
  const escrowBlueprint = cardanoBlueprints?.validators.find((v) => v.title === 'claim_escrow.claim_escrow.spend');
  const policyBlueprint = cardanoBlueprints?.validators.find((v) => v.title === 'policy_nft.policy_nft.spend');
  const matchingEscrow = lockedEscrows.find((esc) => {
    const targetPolicyId = verificationResult?.policyId || activePolicy?.id || null;
    const policyOk = !esc.policyId || !targetPolicyId || esc.policyId === targetPolicyId;
    return (
      esc.status === 'LOCKED' &&
      esc.providerId === formData.providerId &&
      policyOk &&
      esc.maxPayoutLovelace >= Math.round(settledAmountAda * 1_000_000) &&
      esc.deadlinePosix > nowMs + 120_000
    );
  });
  const canUsePlutusEscrow = Boolean(matchingEscrow && escrowBlueprint && hasBlockfrostConfigured());

  const handleCardanoSettlement = async () => {
    if (!verificationResult) return;

    setIsSettling(true);
    setSettlementError(null);

    try {
      const { address: payerAddress } = await cardanoService.connectLace();
      const recipientAddress =
        verificationResult.providerAddress || selectedProvider?.cardanoAddress || payerAddress;

      let result: CardanoSettlementResult;
      if (canUsePlutusEscrow && !preferDirectTransfer && matchingEscrow && escrowBlueprint) {
        const matchedPolicy = policies.find((p) => p.id === (verificationResult.policyId || activePolicy?.id));
        result = await cardanoService.settleEscrowOnCardano({
          escrowCompiledCode: escrowBlueprint.compiledCode,
          policyCompiledCode: policyBlueprint?.compiledCode,
          escrowUtxo: matchingEscrow,
          policyUtxo: matchedPolicy?.cardanoUtxo || null,
          amountAda: settledAmountAda,
          claimAmountLkr: Number.parseFloat(formData.amount),
          claimId: verificationResult.claimId,
          zkProofHash: verificationResult.verificationHash,
          nullifier: verificationResult.nullifier,
          hospitalAddress: recipientAddress,
        });
      } else {
        result = await cardanoService.settleClaimOnCardano(
          recipientAddress,
          settledAmountAda,
          verificationResult.claimId,
          verificationResult.verificationHash,
          verificationResult.nullifier,
        );
      }

      await claimAPI.recordSettlement(verificationResult.claimId, {
        txHash: result.txHash,
        explorerUrl: result.explorerUrl,
        amountAda: result.amountAda,
        recipientAddress: result.recipientAddress,
        settlementMode: result.settlementMode,
        escrowId: result.escrowId,
        nextPolicyUtxo: result.nextPolicyUtxo,
      });

      setSettlementResult(result);
      const [refreshedEscrows, refreshedPolicies] = await Promise.all([
        claimAPI.getCardanoEscrows({ status: 'LOCKED' }).catch(() => []),
        claimAPI.getPolicies().catch(() => []),
      ]);
      setLockedEscrows(refreshedEscrows);
      if (refreshedPolicies.length > 0) setPolicies(refreshedPolicies);
    } catch (err) {
      console.error('Cardano settlement error:', err);
      setSettlementError(
        err instanceof Error
          ? err.message
          : 'Failed to settle on Cardano. Make sure Lace is unlocked on Preprod Testnet.',
      );
    } finally {
      setIsSettling(false);
    }
  };

  const resetForm = () => {
    setFormData({
      claimType: 0,
      amount: '',
      serviceDate: '',
      providerId: '',
      patientId: '',
      policyId: '',
      description: '',
      metadata: '',
    });
    setDocumentName('');
    setDocumentHash('');
    setVerificationResult(null);
    setDuplicateInfo(null);
    setSettlementResult(null);
    setSettlementError(null);
    setError(null);
    setCurrentStep('form');
  };

  if (currentStep === 'verifying') {
    return (
      <div className="flex min-h-[calc(100vh-68px)] items-center justify-center bg-[#F8FAFC] px-4 text-[#0F172A]">
        <Card className="mx-auto max-w-md border-slate-200 bg-white shadow-sm">
          <CardContent className="pt-10 pb-10 text-center">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-[#EEF2FF] text-[#4338CA]">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <h3 className="text-2xl font-bold">Verifying Claim</h3>
            <p className="mt-2 text-sm text-slate-600">{verificationStage}</p>
            <div className="mt-6 space-y-2.5 text-left text-sm text-slate-600">
              {[
                'Validating provider attestation & document hash',
                'Checking cross-insurer nullifier registry',
                'Verifying policy remaining coverage limit',
                'Generating Midnight ZK proof commitment',
              ].map((step) => (
                <div key={step} className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-[#0D9488]" />
                  <span>{step}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (currentStep === 'result' && verificationResult) {
    const displayDate = new Date(
      verificationResult.timestamp > 1e12 ? verificationResult.timestamp : verificationResult.timestamp * 1000,
    ).toLocaleString();
    const isVerified = verificationResult.status === 'VERIFIED';

    return (
      <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-10 text-[#0F172A]">
        <div className="mx-auto max-w-2xl space-y-6">
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="space-y-6 pt-8 pb-8">
              <div className="text-center">
                <div
                  className={`mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl border ${
                    isVerified
                      ? 'border-teal-200 bg-[#F0FDFA] text-[#0D9488]'
                      : 'border-red-200 bg-red-50 text-red-600'
                  }`}
                >
                  {isVerified ? <CheckCircle className="h-8 w-8" /> : <XCircle className="h-8 w-8" />}
                </div>
                <h2 className="text-3xl font-bold">{isVerified ? 'Claim Verified!' : 'Claim Rejected'}</h2>
                <p className="mt-2 text-sm text-slate-600">{verificationResult.message}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Claim ID</p>
                  <p className="mt-1 font-mono font-semibold">{verificationResult.claimId}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-500">Timestamp ({verificationResult.proofMode || 'bridge'})</p>
                  <p className="mt-1 font-medium">{displayDate}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2">
                  <p className="text-xs font-medium text-slate-500">Midnight ZK Proof Hash</p>
                  <p className="mt-1 break-all font-mono text-xs">{verificationResult.verificationHash}</p>
                </div>
                {verificationResult.proofMode === 'midnight-onchain' && verificationResult.txHash && (
                  <div className="rounded-lg border border-indigo-200 bg-[#EEF2FF] p-3.5 sm:col-span-2">
                    <p className="text-xs font-medium text-indigo-800">Live Midnight On-Chain Proof Transaction</p>
                    <p className="mt-1 break-all font-mono text-xs text-indigo-950">{verificationResult.txHash}</p>
                    {verificationResult.midnightContractAddress && (
                      <p className="mt-1 break-all font-mono text-[11px] text-indigo-700">
                        Contract: {verificationResult.midnightContractAddress}
                      </p>
                    )}
                  </div>
                )}
                <div className="rounded-lg border border-indigo-200 bg-[#EEF2FF] p-3.5 sm:col-span-2">
                  <p className="text-xs font-medium text-indigo-800">Spent Nullifier (Double-Claim Guard)</p>
                  <p className="mt-1 break-all font-mono text-xs text-indigo-950">{verificationResult.nullifier}</p>
                </div>
                {verificationResult.documentHash && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:col-span-2">
                    <p className="text-xs font-medium text-slate-500">Off-Chain Document SHA-256</p>
                    <p className="mt-1 break-all font-mono text-xs">{verificationResult.documentHash}</p>
                  </div>
                )}
              </div>

              {isVerified && (
                <div className="space-y-3 rounded-xl border border-teal-200 bg-[#F0FDFA] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-teal-900">
                      <Coins className="h-5 w-5 text-[#0D9488]" />
                      <span>Cardano Preprod Settlement</span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-teal-800">
                      {settledAmountAda.toFixed(2)} tADA → {selectedProvider?.name || 'Hospital'}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[11px] text-teal-800">
                    Recipient: {verificationResult.providerAddress || selectedProvider?.cardanoAddress}
                  </p>
                  {canUsePlutusEscrow && matchingEscrow && !settlementResult && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-white/80 px-3 py-2 text-[11px] text-teal-900">
                      <span>
                        Escrow UTxO: <span className="font-mono font-semibold">{matchingEscrow.id}</span> (
                        {(matchingEscrow.maxPayoutLovelace / 1_000_000).toFixed(2)} tADA cap)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreferDirectTransfer((prev) => !prev)}
                        className="font-semibold text-[#0D9488] underline"
                      >
                        {preferDirectTransfer ? 'Use Plutus V3 Escrow' : 'Use Direct Transfer Fallback'}
                      </button>
                    </div>
                  )}

                  {!settlementResult ? (
                    <Button
                      onClick={handleCardanoSettlement}
                      disabled={isSettling}
                      className="w-full bg-[#0D9488] text-white hover:bg-[#0F766E]"
                    >
                      {isSettling ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Signing & Submitting via Lace...
                        </>
                      ) : (
                        <>
                          <Coins className="mr-2 h-4 w-4" />
                          {canUsePlutusEscrow && !preferDirectTransfer
                            ? `Settle ${settledAmountAda.toFixed(2)} tADA via Plutus V3 Escrow`
                            : `Settle ${settledAmountAda.toFixed(2)} tADA to Hospital on Cardano`}
                        </>
                      )}
                    </Button>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-teal-200 bg-white p-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-teal-800">
                        <CheckCircle className="h-4 w-4 text-[#0D9488]" />
                        <span>
                          {settlementResult.settlementMode === 'plutus-v3-escrow'
                            ? 'Plutus V3 Escrow Settlement Confirmed & Saved!'
                            : 'On-Chain Settlement Confirmed & Saved!'}
                        </span>
                      </div>
                      <p className="break-all font-mono text-xs text-slate-700">TxHash: {settlementResult.txHash}</p>
                      <a
                        href={settlementResult.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-xs font-semibold text-[#0D9488] underline hover:text-[#0F766E]"
                      >
                        View Transaction on CardanoScan
                        <ExternalLink className="ml-1 h-3 w-3" />
                      </a>
                    </div>
                  )}

                  {settlementError && (
                    <Alert className="border-red-200 bg-red-50">
                      <AlertCircle className="h-4 w-4 text-red-600" />
                      <AlertDescription className="text-xs text-red-700">{settlementError}</AlertDescription>
                    </Alert>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                <Button onClick={resetForm} className="flex-1 bg-[#0F172A] text-white hover:bg-slate-800">
                  Verify Another Claim
                </Button>
                <Button variant="outline" className="flex-1 border-slate-300" onClick={() => navigate('/dashboard')}>
                  View Claims Dashboard
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-8 text-[#0F172A]">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Verify Insurance Claim</h1>
            <p className="mt-1 text-slate-600">
              Submit medical claims with client-side document hashing, nullifier checks, and Cardano settlement.
            </p>
          </div>
          <div className="rounded-lg border border-teal-200 bg-[#F0FDFA] px-3 py-2 text-xs">
            <span className="font-semibold text-teal-800">Active Wallet: </span>
            <span className="font-mono text-slate-800">
              {walletAddress.slice(0, 12)}…{walletAddress.slice(-6)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Card className="border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center text-lg">
                  <FileText className="mr-2 h-5 w-5 text-[#0D9488]" />
                  Claim Submission & Document Integrity
                </CardTitle>
                <CardDescription>
                  Raw files never leave your device—only the SHA-256 document hash is attached to the verification.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="claimType">Claim Type</Label>
                      <Select
                        value={formData.claimType.toString()}
                        onValueChange={(value) => handleInputChange('claimType', Number.parseInt(value, 10))}
                      >
                        <SelectTrigger className="mt-1.5 w-full border-slate-300 bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CLAIM_TYPES.map((type) => (
                            <SelectItem key={type.value} value={type.value.toString()}>
                              {type.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="amount" className="flex items-center">
                        <DollarSign className="mr-1 h-4 w-4 text-slate-500" />
                        Amount (LKR)
                      </Label>
                      <Input
                        id="amount"
                        type="number"
                        step="0.01"
                        min="1"
                        value={formData.amount}
                        onChange={(e) => handleInputChange('amount', e.target.value)}
                        className="mt-1.5 font-mono tabular-nums"
                        placeholder="e.g. 12500.00"
                        required
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="serviceDate" className="flex items-center">
                        <Calendar className="mr-1 h-4 w-4 text-slate-500" />
                        Service Date
                      </Label>
                      <Input
                        id="serviceDate"
                        type="date"
                        value={formData.serviceDate}
                        onChange={(e) => handleInputChange('serviceDate', e.target.value)}
                        className="mt-1.5"
                        required
                      />
                    </div>

                    <div>
                      <Label htmlFor="patientId" className="flex items-center">
                        <User className="mr-1 h-4 w-4 text-slate-500" />
                        Patient
                      </Label>
                      <Select
                        value={formData.patientId}
                        onValueChange={(value) => handleInputChange('patientId', value)}
                      >
                        <SelectTrigger className="mt-1.5 w-full border-slate-300 bg-white">
                          <SelectValue placeholder="Select patient" />
                        </SelectTrigger>
                        <SelectContent>
                          {SAMPLE_PATIENTS.map((patient) => (
                            <SelectItem key={patient.id} value={patient.id}>
                              {patient.name} (Age {patient.age})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="providerId" className="flex items-center">
                      <Building className="mr-1 h-4 w-4 text-slate-500" />
                      Healthcare Provider (Settlement Recipient)
                    </Label>
                    <Select
                      value={formData.providerId}
                      onValueChange={(value) => handleInputChange('providerId', value)}
                    >
                      <SelectTrigger className="mt-1.5 w-full border-slate-300 bg-white">
                        <SelectValue placeholder="Select provider" />
                      </SelectTrigger>
                      <SelectContent>
                        {providers.map((provider) => (
                          <SelectItem key={provider.id} value={provider.id}>
                            {provider.name} ({provider.type})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {selectedProvider && (
                      <p className="mt-1 truncate font-mono text-[11px] text-slate-500">
                        Payout address: {selectedProvider.cardanoAddress}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label htmlFor="docFile" className="flex items-center">
                      <Upload className="mr-1 h-4 w-4 text-slate-500" />
                      Medical Document (Hashed Locally via SHA-256)
                    </Label>
                    <Input
                      id="docFile"
                      type="file"
                      onChange={handleFileChange}
                      className="mt-1.5 cursor-pointer"
                    />
                    {documentHash && (
                      <div className="mt-2 rounded-lg border border-indigo-200 bg-[#EEF2FF] p-2.5 text-xs">
                        <p className="font-semibold text-indigo-900">{documentName}</p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-indigo-800">
                          SHA-256: {documentHash}
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="description">Service Summary (Off-Chain)</Label>
                      <Input
                        id="description"
                        value={formData.description}
                        onChange={(e) => handleInputChange('description', e.target.value)}
                        className="mt-1.5"
                        placeholder="Brief description of care"
                      />
                    </div>
                    <div>
                      <Label htmlFor="metadata">Clinical Notes (Off-Chain)</Label>
                      <Input
                        id="metadata"
                        value={formData.metadata}
                        onChange={(e) => handleInputChange('metadata', e.target.value)}
                        className="mt-1.5"
                        placeholder="Private notes"
                      />
                    </div>
                  </div>

                  {error && (
                    <Alert className="border-red-200 bg-red-50">
                      <AlertCircle className="h-4 w-4 text-red-600" />
                      <AlertDescription className="text-red-800">
                        <p className="font-medium">{error}</p>
                        {duplicateInfo?.nullifier && (
                          <p className="mt-1 break-all font-mono text-[11px]">
                            Nullifier: {duplicateInfo.nullifier} (Existing Claim: {duplicateInfo.existingClaimId})
                          </p>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                    <Button
                      type="button"
                      onClick={generateSampleData}
                      variant="outline"
                      className="flex-1 border-slate-300"
                    >
                      <Zap className="mr-2 h-4 w-4 text-[#0D9488]" />
                      Generate Sample
                    </Button>
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex-1 bg-[#0D9488] text-white hover:bg-[#0F766E]"
                    >
                      <Shield className="mr-2 h-4 w-4" />
                      Verify Claim
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5">
            {activePolicy && (
              <Card className="border-blue-200 bg-[#EFF6FF] shadow-sm">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-bold text-blue-900">Active Policy Coverage</CardTitle>
                  <CardDescription className="text-xs text-blue-800">
                    {activePolicy.id} · {activePolicy.tier}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-blue-800">Remaining Limit</span>
                    <span className="font-mono font-bold text-blue-950">
                      LKR {activePolicy.remainingCoverage.toLocaleString()}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-blue-200">
                    <div
                      className="h-full rounded-full bg-blue-600"
                      style={{
                        width: `${Math.max(0, Math.min(100, (activePolicy.remainingCoverage / activePolicy.coverageLimit) * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-blue-700">
                    Limit total: LKR {activePolicy.coverageLimit.toLocaleString()}
                  </p>
                </CardContent>
              </Card>
            )}

            <Card className="border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">Midnight ZK Execution Mode</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-slate-600">
                <div
                  className={`rounded-lg border p-3 ${
                    canUseLiveMidnight
                      ? 'border-indigo-200 bg-[#EEF2FF] text-indigo-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <p className="font-semibold">
                    {canUseLiveMidnight ? 'Live Midnight On-Chain Proving' : 'Express Bridge Fallback Mode'}
                  </p>
                  <p className="mt-1 text-[11px]">
                    {canUseLiveMidnight
                      ? `Connected to Lace DApp Connector. Circuit verifyClaim will execute against ${activeMidnightContract?.slice(0, 12)}…`
                      : connectedLaceApi
                        ? 'Lace connected, but no claim_verifier contract is deployed yet. Deploy one in Role Portals → Insurer Setup to submit live proofs.'
                        : 'Demo wallet active: proofs run via Express bridge / Docker Proof Server (:6300). Connect Midnight Lace for live on-chain submission.'}
                  </p>
                </div>
                {canUseLiveMidnight && (
                  <div>
                    <Label htmlFor="claimProvingMode" className="text-xs text-slate-700">
                      ZK Prover Backend
                    </Label>
                    <select
                      id="claimProvingMode"
                      value={provingMode}
                      onChange={(e) => setProvingMode(e.target.value as MidnightProvingMode)}
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    >
                      <option value="lace">Lace DApp Prover (Browser)</option>
                      <option value="proof-server">Local Docker Proof Server (:6300)</option>
                    </select>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-slate-200 bg-white shadow-sm">
              <CardHeader>
                <CardTitle className="text-base">Verification Guarantees</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs text-slate-600">
                <div className="flex gap-3">
                  <Fingerprint className="h-5 w-5 shrink-0 text-[#4338CA]" />
                  <div>
                    <p className="font-semibold text-slate-900">Double-Claim Nullifier</p>
                    <p>Submitting the same patient, provider, date, and claim type twice is automatically blocked.</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Clock className="h-5 w-5 shrink-0 text-[#0D9488]" />
                  <div>
                    <p className="font-semibold text-slate-900">Hospital Settlement</p>
                    <p>Verified claims settle in tADA directly to the hospital’s Cardano Preprod address.</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ClaimVerifier;
