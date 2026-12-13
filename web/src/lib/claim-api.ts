import { realClaimAPI } from './claim-api-real';

export { ClaimApiError, RealClaimAPI, realClaimAPI } from './claim-api-real';
export type {
  AuditFeedResponse,
  ClaimRecord,
  ClaimSubmissionRequest,
  ClaimVerificationResponse,
  ContractBlueprintsResponse,
  ContractDeploymentResult,
  PolicyRecord,
  ProviderInfo,
  WalletConnection,
} from './claim-api-real';

export const claimAPI = realClaimAPI;
