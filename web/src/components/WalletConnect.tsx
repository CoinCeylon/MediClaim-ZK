import React, { useState } from 'react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Alert, AlertDescription } from './ui/alert';
import { laceWalletService } from '../lib/lace-wallet';
import { claimAPI } from '../lib/claim-api';
import { Wallet, Shield, Key, CheckCircle, AlertCircle, ArrowRight, Copy, LogOut, Loader2, Zap } from 'lucide-react';

interface WalletConnectProps {
  onConnect: (address: string) => void;
  onDisconnect?: () => void;
  isConnected?: boolean;
  walletAddress?: string;
}

const DEMO_ADDRESS = 'mn_shield-addr_preprod1demo000000000000000000000000000000';

const WalletConnect: React.FC<WalletConnectProps> = ({
  onConnect,
  onDisconnect,
  isConnected = false,
  walletAddress = '',
}) => {
  const [seedInput, setSeedInput] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showSeedInput, setShowSeedInput] = useState(false);
  const [laceAvailable] = useState(() => laceWalletService.isAvailable());
  const [connectingLace, setConnectingLace] = useState(false);
  const laceStatus = laceWalletService.getConnectionStatus();
  const hasLaceConnectedApi = Boolean(laceWalletService.getConnectedApi());

  const validateSeed = (seed: string): boolean => {
    const cleanSeed = seed.trim().replace(/^0x/, '');
    return /^[0-9a-fA-F]{64}$/.test(cleanSeed);
  };

  const handleConnectLace = async () => {
    setConnectingLace(true);
    setError('');
    setSuccess('');

    try {
      const connection = await laceWalletService.connect();
      try {
        const session = await laceWalletService.authenticate(claimAPI.getBaseUrl());
        await claimAPI.authenticateWithLace(connection.address, session.token, session.expiresAt);
      } catch {
        // Bridge offline or challenge skipped: still bind active address
        claimAPI.setActiveAddress(connection.address);
      }

      setSuccess(`Lace wallet connected! Address: ${connection.address}`);
      window.setTimeout(() => {
        onConnect(connection.address);
      }, 450);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect Lace wallet');
    } finally {
      setConnectingLace(false);
    }
  };

  const handleConnectSeed = async () => {
    if (!showSeedInput) {
      setShowSeedInput(true);
      return;
    }

    if (!validateSeed(seedInput)) {
      setError('Invalid seed. Must be exactly 64 hexadecimal characters.');
      return;
    }

    setIsConnecting(true);
    setError('');

    try {
      const result = await claimAPI.connectWallet(seedInput);
      setSuccess('Wallet authenticated with API bridge! Redirecting...');
      window.setTimeout(() => {
        setIsConnecting(false);
        onConnect(result.address);
      }, 400);
    } catch (err) {
      setIsConnecting(false);
      setError(err instanceof Error ? err.message : 'Failed to connect wallet seed.');
    }
  };

  const handleGenerateWallet = async () => {
    setIsConnecting(true);
    setError('');

    try {
      const generated = await claimAPI.generateWallet();
      setSeedInput(generated.seed);
      setSuccess('Generated wallet session via Express bridge! Redirecting...');
      window.setTimeout(() => {
        setIsConnecting(false);
        onConnect(generated.address);
      }, 400);
    } catch {
      // Offline fallback if Express backend is not started
      claimAPI.setActiveAddress(DEMO_ADDRESS);
      setSuccess('Demo wallet connected (offline fallback)! Redirecting...');
      window.setTimeout(() => {
        setIsConnecting(false);
        onConnect(DEMO_ADDRESS);
      }, 400);
    }
  };

  const copyToClipboard = (text: string) => {
    void navigator.clipboard.writeText(text);
    setSuccess('Copied to clipboard!');
    window.setTimeout(() => setSuccess(''), 2000);
  };

  const handleDisconnect = async () => {
    const token = claimAPI.getWalletInfo().sessionToken;
    if (token) {
      try {
        await laceWalletService.logout(claimAPI.getBaseUrl(), token);
      } catch {
        // Ignore network errors on logout
      }
    }
    laceWalletService.disconnect();
    claimAPI.disconnect();
    setSeedInput('');
    setShowSeedInput(false);
    setError('');
    setSuccess('');
    onDisconnect?.();
  };

  if (isConnected && walletAddress) {
    return (
      <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
        <div className="mx-auto max-w-2xl space-y-6">
          <div className="text-center">
            <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl bg-[#F0FDFA] text-[#0D9488] border border-teal-200">
              <CheckCircle className="h-8 w-8" />
            </div>
            <h1 className="text-3xl font-bold tracking-tight">Wallet Connected</h1>
            <p className="mt-2 text-slate-600">Your session is synced for Midnight ZK verification and Cardano settlement.</p>
          </div>

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardContent className="space-y-6 pt-6 pb-6">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-[#F0FDFA] p-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-teal-800">Active Wallet</p>
                    <p className="truncate font-mono text-sm text-slate-900">{walletAddress}</p>
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => copyToClipboard(walletAddress)}>
                  <Copy className="h-4 w-4" />
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <Shield className="mx-auto mb-2 h-7 w-7 text-indigo-600" />
                  <p className="font-semibold text-slate-900">Midnight ZK Mode</p>
                  <p className="text-xs text-slate-500">
                    {hasLaceConnectedApi
                      ? `Live Lace Prover (${laceStatus.configuration?.networkId || 'preprod'})`
                      : claimAPI.isSessionValid()
                        ? 'Bridge Bearer session (Fallback mode)'
                        : 'Local address session'}
                  </p>
                  {laceStatus.configuration?.indexerUri && (
                    <p className="mt-1 truncate font-mono text-[10px] text-slate-400">
                      {laceStatus.configuration.indexerUri}
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                  <Key className="mx-auto mb-2 h-7 w-7 text-[#0D9488]" />
                  <p className="font-semibold text-slate-900">Private Witnesses</p>
                  <p className="text-xs text-slate-500">Retained locally on client</p>
                </div>
              </div>

              {success && (
                <Alert className="border-teal-200 bg-[#F0FDFA]">
                  <CheckCircle className="h-4 w-4 text-[#0D9488]" />
                  <AlertDescription className="text-teal-900">{success}</AlertDescription>
                </Alert>
              )}

              <Button
                onClick={handleDisconnect}
                variant="outline"
                className="w-full border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Disconnect Wallet
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-68px)] bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="mx-auto max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-2xl border border-indigo-200 bg-[#EEF2FF] text-[#4338CA]">
            <Wallet className="h-8 w-8" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Connect Wallet</h1>
          <p className="mt-2 text-sm text-slate-600">
            Connect Lace for Cardano settlement and Midnight privacy proofs, or generate a demo session.
          </p>
        </div>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center text-lg">
              <Shield className="mr-2 h-5 w-5 text-[#0D9488]" />
              Wallet Authentication
            </CardTitle>
            <CardDescription>
              {showSeedInput
                ? 'Enter a 64-character hex seed to derive your session address'
                : 'Choose Lace wallet or create a demo session via the Express bridge'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!showSeedInput ? (
              <div className="space-y-3">
                {laceAvailable && (
                  <>
                    <Button
                      onClick={handleConnectLace}
                      disabled={connectingLace}
                      className="w-full bg-[#4338CA] text-white hover:bg-indigo-800"
                    >
                      {connectingLace ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Connecting Lace...
                        </>
                      ) : (
                        <>
                          <Zap className="mr-2 h-4 w-4" />
                          Connect Lace Wallet
                        </>
                      )}
                    </Button>
                    <div className="text-center text-xs text-slate-400">or</div>
                  </>
                )}

                <Button
                  onClick={handleGenerateWallet}
                  disabled={isConnecting}
                  className="w-full bg-[#0D9488] text-white hover:bg-[#0F766E]"
                >
                  {isConnecting ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      Generate Demo Wallet
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>

                <div className="text-center text-xs text-slate-400">or</div>

                <Button
                  onClick={() => setShowSeedInput(true)}
                  variant="outline"
                  className="w-full border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                >
                  Connect with Existing 64-Hex Seed
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <Label htmlFor="seed">Wallet Seed (64 hex chars)</Label>
                  <Input
                    id="seed"
                    type="password"
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value)}
                    className="mt-1.5 font-mono"
                    placeholder="Enter 64 hexadecimal characters"
                  />
                </div>

                {seedInput && (
                  <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                    {validateSeed(seedInput) ? (
                      <>
                        <CheckCircle className="h-4 w-4 text-[#0D9488]" />
                        <span className="font-medium text-teal-800">Valid 64-char hex seed</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="h-4 w-4 text-red-600" />
                        <span className="font-medium text-red-700">Must be exactly 64 hex characters</span>
                      </>
                    )}
                  </div>
                )}

                <Button
                  onClick={handleConnectSeed}
                  disabled={isConnecting || !validateSeed(seedInput)}
                  className="w-full bg-[#0D9488] text-white hover:bg-[#0F766E]"
                >
                  {isConnecting ? 'Connecting...' : 'Connect Seed'}
                </Button>

                <Button
                  onClick={() => setShowSeedInput(false)}
                  variant="outline"
                  className="w-full border-slate-300"
                >
                  Back
                </Button>
              </div>
            )}

            {error && (
              <Alert className="border-red-200 bg-red-50">
                <AlertCircle className="h-4 w-4 text-red-600" />
                <AlertDescription className="text-red-700">{error}</AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert className="border-teal-200 bg-[#F0FDFA]">
                <CheckCircle className="h-4 w-4 text-[#0D9488]" />
                <AlertDescription className="text-teal-900">{success}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default WalletConnect;
