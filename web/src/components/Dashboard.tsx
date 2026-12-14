import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Alert, AlertDescription } from './ui/alert';
import { claimAPI, type ClaimRecord } from '../lib/claim-api';
import { hashFileSha256 } from '../lib/crypto-utils';
import {
  Shield,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  FileText,
  DollarSign,
  Eye,
  RefreshCw,
  TrendingUp,
  Activity,
  AlertCircle,
  ExternalLink,
  X,
  FileCheck2,
} from 'lucide-react';

interface DashboardProps {
  walletAddress: string;
}

interface DashboardStats {
  totalClaims: number;
  verifiedClaims: number;
  rejectedClaims: number;
  pendingClaims: number;
  totalAmount: number;
  verifiedAmount: number;
}

const Dashboard: React.FC<DashboardProps> = ({ walletAddress }) => {
  const navigate = useNavigate();
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalClaims: 0,
    verifiedClaims: 0,
    rejectedClaims: 0,
    pendingClaims: 0,
    totalAmount: 0,
    verifiedAmount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedClaim, setSelectedClaim] = useState<ClaimRecord | null>(null);
  const [tamperStatus, setTamperStatus] = useState<{ matches: boolean; submittedHash: string } | null>(null);

  const applyClaimsData = useCallback((claimsData: ClaimRecord[]) => {
    setClaims(claimsData);

    const totalClaims = claimsData.length;
    const verifiedClaims = claimsData.filter((c) => c.status === 'VERIFIED').length;
    const rejectedClaims = claimsData.filter((c) => c.status === 'REJECTED').length;
    const pendingClaims = claimsData.filter((c) => c.status === 'PENDING').length;
    const totalAmount = claimsData.reduce((sum, c) => sum + c.amount, 0);
    const verifiedAmount = claimsData.filter((c) => c.status === 'VERIFIED').reduce((sum, c) => sum + c.amount, 0);

    setStats({
      totalClaims,
      verifiedClaims,
      rejectedClaims,
      pendingClaims,
      totalAmount,
      verifiedAmount,
    });
  }, []);

  const loadClaims = useCallback(async () => {
    setIsLoading(true);
    try {
      const claimsData = await claimAPI.getClaims(walletAddress);
      applyClaimsData(claimsData);
    } catch (error) {
      console.error('Failed to load claims:', error);
    } finally {
      setIsLoading(false);
    }
  }, [applyClaimsData, walletAddress]);

  useEffect(() => {
    let active = true;
    claimAPI
      .getClaims(walletAddress)
      .then((claimsData) => {
        if (active) applyClaimsData(claimsData);
      })
      .catch((error) => {
        console.error('Failed to load claims:', error);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyClaimsData, walletAddress]);

  const filteredClaims = useMemo(() => {
    let filtered = claims;

    if (searchTerm) {
      const normalizedSearch = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (claim) =>
          claim.id.toLowerCase().includes(normalizedSearch) ||
          claim.claimType.toLowerCase().includes(normalizedSearch) ||
          claim.providerName.toLowerCase().includes(normalizedSearch),
      );
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((claim) => claim.status === statusFilter);
    }

    return filtered;
  }, [claims, searchTerm, statusFilter]);

  const handleVerifyIntegrityFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClaim?.documentHash) return;
    const hash = await hashFileSha256(file);
    try {
      const res = await claimAPI.verifyDocumentHash(selectedClaim.id, hash);
      setTamperStatus({ matches: res.matches, submittedHash: res.submittedHash });
    } catch {
      setTamperStatus({
        matches: hash.toLowerCase() === selectedClaim.documentHash.toLowerCase(),
        submittedHash: hash,
      });
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'VERIFIED':
        return 'bg-[#F0FDFA] text-teal-800 border-teal-200';
      case 'REJECTED':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'PENDING':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'VERIFIED':
        return <CheckCircle className="h-3.5 w-3.5" />;
      case 'REJECTED':
        return <XCircle className="h-3.5 w-3.5" />;
      case 'PENDING':
        return <Clock className="h-3.5 w-3.5" />;
      default:
        return <AlertCircle className="h-3.5 w-3.5" />;
    }
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat('en-LK', {
      style: 'currency',
      currency: 'LKR',
      maximumFractionDigits: 2,
    }).format(amount);

  if (isLoading) {
    return (
      <div className="flex min-h-[calc(100vh-68px)] items-center justify-center bg-[#F8FAFC] text-[#0F172A]">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-4 border-[#0D9488] border-t-transparent" />
          <p className="text-sm text-slate-600">Loading verified claims...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-8 text-[#0F172A]">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Claims Dashboard</h1>
            <p className="mt-1 text-slate-600">Monitor ZK-verified claims, document integrity, and Cardano payouts.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-lg border border-teal-200 bg-[#F0FDFA] px-3 py-2 text-xs">
              <span className="font-semibold text-teal-800">Wallet: </span>
              <span className="font-mono">
                {walletAddress.slice(0, 12)}…{walletAddress.slice(-6)}
              </span>
            </div>
            <Button onClick={loadClaims} variant="outline" size="sm" className="border-slate-300 bg-white">
              <RefreshCw className="mr-1.5 h-4 w-4" />
              Refresh
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="flex items-center justify-between pt-5 pb-5">
              <div>
                <p className="text-xs font-medium text-slate-500">Total Claims</p>
                <p className="mt-1 text-2xl font-bold">{stats.totalClaims}</p>
              </div>
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-blue-50 text-blue-600">
                <FileText className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="flex items-center justify-between pt-5 pb-5">
              <div>
                <p className="text-xs font-medium text-slate-500">Verified</p>
                <p className="mt-1 text-2xl font-bold text-[#0D9488]">{stats.verifiedClaims}</p>
              </div>
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-[#F0FDFA] text-[#0D9488]">
                <CheckCircle className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="flex items-center justify-between pt-5 pb-5">
              <div>
                <p className="text-xs font-medium text-slate-500">Approval Rate</p>
                <p className="mt-1 text-2xl font-bold">
                  {stats.totalClaims ? Math.round((stats.verifiedClaims / stats.totalClaims) * 100) : 0}%
                </p>
              </div>
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-[#EEF2FF] text-[#4338CA]">
                <TrendingUp className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="flex items-center justify-between pt-5 pb-5">
              <div>
                <p className="text-xs font-medium text-slate-500">Verified Volume</p>
                <p className="mt-1 font-mono text-2xl font-bold tabular-nums">{formatCurrency(stats.verifiedAmount)}</p>
              </div>
              <div className="grid h-11 w-11 place-items-center rounded-lg bg-amber-50 text-amber-600">
                <DollarSign className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="pt-5 pb-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Search claims by ID, type, or provider..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {['all', 'VERIFIED', 'PENDING', 'REJECTED'].map((status) => (
                  <Button
                    key={status}
                    variant={statusFilter === status ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setStatusFilter(status)}
                    className={
                      statusFilter === status ? 'bg-[#0F172A] text-white' : 'border-slate-300 bg-white text-slate-700'
                    }
                  >
                    {status === 'all' ? 'All' : status}
                  </Button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center text-lg">
              <Activity className="mr-2 h-5 w-5 text-[#0D9488]" />
              Claim History
            </CardTitle>
            <CardDescription>Click View on any claim to inspect its ZK commitment, Cardano tx, or check document integrity.</CardDescription>
          </CardHeader>
          <CardContent>
            {filteredClaims.length === 0 ? (
              <div className="py-12 text-center">
                <FileText className="mx-auto mb-3 h-12 w-12 text-slate-300" />
                <h3 className="text-lg font-semibold">No Claims Found</h3>
                <p className="mt-1 mb-5 text-sm text-slate-500">
                  {searchTerm || statusFilter !== 'all'
                    ? 'No claims match your current filters.'
                    : "You haven't submitted any claims with this wallet yet."}
                </p>
                <Button onClick={() => navigate('/verify')} className="bg-[#0D9488] text-white hover:bg-[#0F766E]">
                  <Shield className="mr-2 h-4 w-4" />
                  Submit First Claim
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredClaims.map((claim) => (
                  <div
                    key={claim.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:bg-slate-50"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                      <div className="flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-mono text-sm font-bold">#{claim.id}</h3>
                          <Badge className={`border ${getStatusColor(claim.status)}`}>
                            <span className="flex items-center gap-1">
                              {getStatusIcon(claim.status)}
                              {claim.status}
                            </span>
                          </Badge>
                          {claim.proofMode === 'midnight-onchain' && (
                            <Badge className="border border-indigo-200 bg-[#EEF2FF] text-indigo-800">
                              Midnight ZK On-Chain
                            </Badge>
                          )}
                          {claim.settlementTxHash && (
                            <Badge className="border border-blue-200 bg-blue-50 text-blue-800">
                              Cardano Settled ({claim.settlementAmountAda ?? 2} tADA)
                            </Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                          <div>
                            <p className="text-slate-500">Type</p>
                            <p className="font-semibold text-slate-900">{claim.claimType}</p>
                          </div>
                          <div>
                            <p className="text-slate-500">Amount</p>
                            <p className="font-mono font-semibold tabular-nums">{formatCurrency(claim.amount)}</p>
                          </div>
                          <div>
                            <p className="text-slate-500">Provider</p>
                            <p className="font-semibold text-slate-900">{claim.providerName}</p>
                          </div>
                          <div>
                            <p className="text-slate-500">ZK Hash</p>
                            <p className="font-mono text-slate-700">
                              {claim.verificationHash.slice(0, 10)}…{claim.verificationHash.slice(-6)}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {claim.settlementExplorerUrl && (
                          <a
                            href={claim.settlementExplorerUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center rounded-md border border-teal-200 bg-[#F0FDFA] px-2.5 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            CardanoScan
                            <ExternalLink className="ml-1 h-3 w-3" />
                          </a>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setSelectedClaim(claim);
                            setTamperStatus(null);
                          }}
                          className="border-slate-300 bg-white"
                        >
                          <Eye className="mr-1.5 h-4 w-4" />
                          View
                        </Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {selectedClaim && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Claim ${selectedClaim.id} details`}
        >
          <Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto border-slate-200 bg-white shadow-xl">
            <CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-slate-200">
              <div>
                <CardTitle className="font-mono text-lg">Claim #{selectedClaim.id}</CardTitle>
                <CardDescription>
                  {selectedClaim.claimType} · {selectedClaim.providerName}
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelectedClaim(null)} aria-label="Close detail">
                <X className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-4 pt-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-slate-500">Status</p>
                  <p className="mt-0.5 font-semibold">{selectedClaim.status}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-slate-500">Amount</p>
                  <p className="mt-0.5 font-mono font-semibold">{formatCurrency(selectedClaim.amount)}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 sm:col-span-2">
                  <p className="text-slate-500">
                    ZK Proof Commitment Hash ({selectedClaim.proofMode || 'bridge'})
                  </p>
                  <p className="mt-0.5 break-all font-mono">{selectedClaim.verificationHash}</p>
                </div>
                {selectedClaim.proofMode === 'midnight-onchain' && selectedClaim.txHash && (
                  <div className="rounded-lg border border-indigo-200 bg-[#EEF2FF] p-3 sm:col-span-2">
                    <p className="font-semibold text-indigo-900">Midnight On-Chain Proof Tx</p>
                    <p className="mt-0.5 break-all font-mono text-indigo-800">{selectedClaim.txHash}</p>
                    {selectedClaim.midnightContractAddress && (
                      <p className="mt-1 break-all font-mono text-[11px] text-indigo-700">
                        Contract: {selectedClaim.midnightContractAddress}
                      </p>
                    )}
                  </div>
                )}
                {selectedClaim.nullifier && (
                  <div className="rounded-lg border border-indigo-200 bg-[#EEF2FF] p-3 sm:col-span-2">
                    <p className="text-indigo-800">Spent Nullifier</p>
                    <p className="mt-0.5 break-all font-mono text-indigo-950">{selectedClaim.nullifier}</p>
                  </div>
                )}
                {selectedClaim.settlementTxHash && (
                  <div className="rounded-lg border border-teal-200 bg-[#F0FDFA] p-3 sm:col-span-2">
                    <p className="font-semibold text-teal-900">Cardano Settlement Tx</p>
                    <p className="mt-0.5 break-all font-mono text-teal-800">{selectedClaim.settlementTxHash}</p>
                    {selectedClaim.settlementExplorerUrl && (
                      <a
                        href={selectedClaim.settlementExplorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center font-semibold text-[#0D9488] underline"
                      >
                        Open on CardanoScan <ExternalLink className="ml-1 h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {selectedClaim.documentHash && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <FileCheck2 className="h-4 w-4 text-[#0D9488]" />
                    <span>Tamper-Evidence Check (Off-Chain Document Hash)</span>
                  </div>
                  <p className="break-all font-mono text-[11px] text-slate-600">
                    Recorded SHA-256: {selectedClaim.documentHash}
                  </p>
                  <Input type="file" onChange={handleVerifyIntegrityFile} className="bg-white" />
                  {tamperStatus && (
                    <Alert className={tamperStatus.matches ? 'border-teal-200 bg-[#F0FDFA]' : 'border-red-200 bg-red-50'}>
                      <AlertDescription className={tamperStatus.matches ? 'text-teal-900' : 'text-red-800'}>
                        {tamperStatus.matches
                          ? 'Document INTACT: SHA-256 hash matches the on-chain commitment.'
                          : `TAMPERED / MISMATCH: Submitted hash ${tamperStatus.submittedHash.slice(0, 16)}… does not match recorded hash.`}
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
