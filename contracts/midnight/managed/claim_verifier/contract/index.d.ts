import type * as __compactRuntime from '@midnight-ntwrk/compact-runtime';

export type Witnesses<PS> = {
  patientSecret(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  diagnosisHash(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
  claimAmount(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, bigint];
  policyRemainingCoverage(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, bigint];
  providerAttestation(context: __compactRuntime.WitnessContext<Ledger, PS>): [PS, Uint8Array];
}

export type ImpureCircuits<PS> = {
  verifyClaim(context: __compactRuntime.CircuitContext<PS>,
              claimId_0: Uint8Array,
              serviceTag_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type ProvableCircuits<PS> = {
  verifyClaim(context: __compactRuntime.CircuitContext<PS>,
              claimId_0: Uint8Array,
              serviceTag_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type PureCircuits = {
}

export type Circuits<PS> = {
  verifyClaim(context: __compactRuntime.CircuitContext<PS>,
              claimId_0: Uint8Array,
              serviceTag_0: Uint8Array): Promise<__compactRuntime.CircuitResults<PS, Uint8Array>>;
}

export type Ledger = {
  readonly verifiedClaimsCount: bigint;
  spentNullifiers: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
  verifiedCommitments: {
    isEmpty(): boolean;
    size(): bigint;
    member(elem_0: Uint8Array): boolean;
    [Symbol.iterator](): Iterator<Uint8Array>
  };
}

export declare class Contract<PS = any, W extends Witnesses<PS> = Witnesses<PS>> {
  witnesses: W;
  circuits: Circuits<PS>;
  impureCircuits: ImpureCircuits<PS>;
  provableCircuits: ProvableCircuits<PS>;
  constructor(witnesses: W);
  initialState(context: __compactRuntime.ConstructorContext<PS>): Promise<__compactRuntime.ConstructorResult<PS>>;
}

export declare function ledger(state: __compactRuntime.StateValue | __compactRuntime.ChargedState): Ledger;
export declare const pureCircuits: PureCircuits;
export declare const expectedVk: Record<string, string>;
export declare const circuitSignatures: __compactRuntime.CircuitSignatures;
export declare const declaredInterfaces: __compactRuntime.DeclaredInterfaces;
