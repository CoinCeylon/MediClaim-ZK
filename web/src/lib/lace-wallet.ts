import type { Configuration, ConnectedAPI, InitialAPI } from '@midnightntwrk/dapp-connector-api';

interface LegacyWalletAPI {
  state(): Promise<{ address: string; coinPublicKey?: string }>;
}

interface LegacyDAppConnectorAPI {
  isEnabled?: () => Promise<boolean>;
  enable?: () => Promise<LegacyWalletAPI>;
}

export type MidnightWalletHandle = InitialAPI & LegacyDAppConnectorAPI;

export interface LaceWalletConnection {
  address: string;
  isConnected: boolean;
  wallet?: MidnightWalletHandle;
  configuration?: Configuration | null;
}

export interface AuthChallenge {
  nonce: string;
  expiresAt: number;
}

export interface AuthSession {
  token: string;
  expiresAt: number;
  address: string;
}

export class LaceWalletService {
  private wallet: MidnightWalletHandle | null = null;
  private connectedApi: ConnectedAPI | null = null;
  private configuration: Configuration | null = null;
  private isConnected = false;
  private currentAddress = '';

  /**
   * Check if Lace wallet extension is available
   */
  isAvailable(): boolean {
    return !!window.midnight?.mnLace;
  }

  /**
   * Expose the active Midnight DApp Connector v4 ConnectedAPI when connected via Lace
   */
  getConnectedApi(): ConnectedAPI | null {
    return this.connectedApi;
  }

  async getConfiguration(): Promise<Configuration | null> {
    if (!this.connectedApi || typeof this.connectedApi.getConfiguration !== 'function') {
      return this.configuration;
    }
    this.configuration = await this.connectedApi.getConfiguration();
    return this.configuration;
  }

  /**
   * Get the current connection status
   */
  getConnectionStatus(): LaceWalletConnection {
    return {
      address: this.currentAddress,
      isConnected: this.isConnected,
      wallet: this.wallet || undefined,
      configuration: this.configuration,
    };
  }

  /**
   * Connect to Lace wallet and request access
   */
  async connect(): Promise<LaceWalletConnection> {
    if (!this.isAvailable()) {
      throw new Error('Lace wallet extension not found. Please install the Lace wallet extension.');
    }

    try {
      const laceConnector = window.midnight!.mnLace as MidnightWalletHandle;
      let address = '';
      let coinPublicKey: string | undefined;

      if (typeof laceConnector.connect === 'function') {
        const rawNetworkId = (import.meta.env.VITE_NETWORK_ID as string) || 'preprod';
        const networkId = rawNetworkId.toLowerCase() === 'testnet' ? 'preprod' : rawNetworkId;
        const connected = await laceConnector.connect(networkId);
        if (typeof connected.hintUsage === 'function') {
          await connected
            .hintUsage([
              'getConfiguration',
              'getShieldedAddresses',
              'getProvingProvider',
              'balanceUnsealedTransaction',
              'submitTransaction',
              'signData',
            ])
            .catch(() => undefined);
        }
        const shielded = await connected.getShieldedAddresses();
        this.connectedApi = connected;
        this.configuration =
          typeof connected.getConfiguration === 'function'
            ? await connected.getConfiguration().catch(() => null)
            : null;
        address = shielded.shieldedAddress;
        coinPublicKey = shielded.shieldedCoinPublicKey;
      } else if (typeof laceConnector.enable === 'function') {
        const walletAPI = await laceConnector.enable();
        const walletState = await walletAPI.state();
        address = walletState.address;
        coinPublicKey = walletState.coinPublicKey;
      } else {
        throw new Error('Unsupported Midnight DApp connector interface.');
      }

      this.wallet = laceConnector;
      this.isConnected = true;
      this.currentAddress = address;

      console.log('Lace wallet connected:', {
        address: this.currentAddress,
        coinPublicKey,
        configuration: this.configuration,
      });

      return this.getConnectionStatus();
    } catch (error) {
      console.error('Failed to connect to Lace wallet:', error);
      throw new Error('Failed to connect to Lace wallet. Please check your extension and try again.', { cause: error });
    }
  }

  /**
   * Disconnect from Lace wallet
   */
  disconnect(): void {
    this.wallet = null;
    this.connectedApi = null;
    this.configuration = null;
    this.isConnected = false;
    this.currentAddress = '';
  }

  /**
   * Request authentication challenge from API bridge
   */
  async requestChallenge(apiBaseUrl: string): Promise<AuthChallenge> {
    if (!this.isConnected || !this.currentAddress) {
      throw new Error('Wallet not connected');
    }

    const response = await fetch(`${apiBaseUrl}/api/auth/challenge`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        address: this.currentAddress,
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to request authentication challenge');
    }

    return response.json();
  }

  /**
   * Sign a message (challenge nonce) using Lace wallet
   */
  async signChallenge(nonce: string): Promise<string | null> {
    if (!this.isConnected || !this.wallet) {
      throw new Error('Wallet not connected');
    }

    try {
      if (this.connectedApi && typeof this.connectedApi.signData === 'function') {
        const result = await this.connectedApi.signData(nonce, {
          encoding: 'text',
          keyType: 'unshielded',
        });
        return result.signature;
      }

      console.warn('Lace wallet message signing not yet available, proceeding without signature');
      return null;
    } catch (error) {
      console.error('Failed to sign challenge:', error);
      return null;
    }
  }

  /**
   * Complete authentication flow with API bridge
   */
  async authenticate(apiBaseUrl: string): Promise<AuthSession> {
    if (!this.isConnected || !this.currentAddress) {
      throw new Error('Wallet not connected');
    }

    // Step 1: Request challenge
    const challenge = await this.requestChallenge(apiBaseUrl);

    // Step 2: Sign challenge (optional for now)
    const signature = await this.signChallenge(challenge.nonce);

    // Step 3: Verify challenge with API bridge
    const response = await fetch(`${apiBaseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        address: this.currentAddress,
        signature: signature,
      }),
    });

    if (!response.ok) {
      throw new Error('Authentication failed');
    }

    const result = await response.json();
    return result.session;
  }

  /**
   * Logout from authenticated session
   */
  async logout(apiBaseUrl: string, sessionToken: string): Promise<void> {
    await fetch(`${apiBaseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        token: sessionToken,
      }),
    });
  }
}

// Singleton instance
export const laceWalletService = new LaceWalletService();
