import { realClaimAPI } from './claim-api-real';

export { ClaimApiError, RealClaimAPI, realClaimAPI } from './claim-api-real';
export type {
  ActiveMidnightContractResponse,
  AuditFeedResponse,
  CardanoEscrowRecord,
  CardanoPolicyUtxoRef,
  ClaimRecord,
  ClaimSubmissionRequest,
  ClaimVerificationResponse,
  ContractBlueprintsResponse,
  ContractDeploymentResult,
  MidnightProofReceipt,
  PolicyRecord,
  ProviderInfo,
  WalletConnection,
} from './claim-api-real';

export const claimAPI = realClaimAPI;
