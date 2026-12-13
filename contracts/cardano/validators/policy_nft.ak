use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/primitive/bytearray
use cardano/address
use cardano/assets
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
  placeholder,
}

pub type PolicyDatum {
  insurer_pkh: VerificationKeyHash,
  policy_hash: ByteArray,
  coverage_limit: Int,
  remaining_coverage: Int,
  active: Bool,
}

pub type PolicyRedeemer {
  ApplyClaim { claim_amount: Int, nullifier: ByteArray }
  DeactivatePolicy
}

validator policy_nft {
  spend(
    datum_opt: Option<PolicyDatum>,
    redeemer: PolicyRedeemer,
    utxo: OutputReference,
    tx: Transaction,
  ) {
    expect Some(datum) = datum_opt
    expect Some(own_input) = find_input(tx.inputs, utxo)
    let script_address = own_input.output.address

    when redeemer is {
      ApplyClaim { claim_amount, nullifier } -> {
        let valid_state =
          datum.active && claim_amount > 0 && claim_amount <= datum.remaining_coverage && bytearray.length(
            nullifier,
          ) == 32

        let expected_remaining = datum.remaining_coverage - claim_amount

        let has_updated_output =
          list.any(
            tx.outputs,
            fn(out) {
              if out.address == script_address {
                when out.datum is {
                  InlineDatum(raw) -> {
                    expect next_datum: PolicyDatum = raw
                    next_datum.insurer_pkh == datum.insurer_pkh && next_datum.policy_hash == datum.policy_hash && next_datum.coverage_limit == datum.coverage_limit && next_datum.remaining_coverage == expected_remaining && next_datum.active == datum.active
                  }
                  _ -> False
                }
              } else {
                False
              }
            },
          )

        valid_state && has_updated_output
      }

      DeactivatePolicy -> list.has(tx.extra_signatories, datum.insurer_pkh)
    }
  }

  else(_) {
    fail
  }
}

const insurer_vk: VerificationKeyHash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const script_hash_bytes: ByteArray =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

const sample_nullifier: ByteArray =
  #"3333333333333333333333333333333333333333333333333333333333333333"

fn own_utxo_ref() -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000002",
    output_index: 0,
  }
}

fn base_policy_datum() -> PolicyDatum {
  PolicyDatum {
    insurer_pkh: insurer_vk,
    policy_hash: #"4444444444444444444444444444444444444444444444444444444444444444",
    coverage_limit: 500_000,
    remaining_coverage: 500_000,
    active: True,
  }
}

test apply_valid_claim_updates_remaining_coverage() {
  let datum = base_policy_datum()
  let script_addr = address.from_script(script_hash_bytes)
  let in_utxo =
    Input {
      output_reference: own_utxo_ref(),
      output: Output {
        address: script_addr,
        value: assets.from_lovelace(2_000_000),
        datum: InlineDatum(datum),
        reference_script: None,
      },
    }
  let next_datum = PolicyDatum { ..datum, remaining_coverage: 375_000 }
  let out_utxo =
    Output {
      address: script_addr,
      value: assets.from_lovelace(2_000_000),
      datum: InlineDatum(next_datum),
      reference_script: None,
    }
  let tx = Transaction { ..placeholder, inputs: [in_utxo], outputs: [out_utxo] }
  policy_nft.spend(
    Some(datum),
    ApplyClaim { claim_amount: 125_000, nullifier: sample_nullifier },
    own_utxo_ref(),
    tx,
  )
}

test reject_claim_exceeding_remaining_coverage() fail {
  let datum = PolicyDatum { ..base_policy_datum(), remaining_coverage: 50_000 }
  let script_addr = address.from_script(script_hash_bytes)
  let in_utxo =
    Input {
      output_reference: own_utxo_ref(),
      output: Output {
        address: script_addr,
        value: assets.from_lovelace(2_000_000),
        datum: InlineDatum(datum),
        reference_script: None,
      },
    }
  let next_datum = PolicyDatum { ..datum, remaining_coverage: -25_000 }
  let out_utxo =
    Output {
      address: script_addr,
      value: assets.from_lovelace(2_000_000),
      datum: InlineDatum(next_datum),
      reference_script: None,
    }
  let tx = Transaction { ..placeholder, inputs: [in_utxo], outputs: [out_utxo] }
  policy_nft.spend(
    Some(datum),
    ApplyClaim { claim_amount: 75_000, nullifier: sample_nullifier },
    own_utxo_ref(),
    tx,
  )
}

test reject_inactive_policy() fail {
  let datum = PolicyDatum { ..base_policy_datum(), active: False }
  let script_addr = address.from_script(script_hash_bytes)
  let in_utxo =
    Input {
      output_reference: own_utxo_ref(),
      output: Output {
        address: script_addr,
        value: assets.from_lovelace(2_000_000),
        datum: InlineDatum(datum),
        reference_script: None,
      },
    }
  let next_datum = PolicyDatum { ..datum, remaining_coverage: 490_000 }
  let out_utxo =
    Output {
      address: script_addr,
      value: assets.from_lovelace(2_000_000),
      datum: InlineDatum(next_datum),
      reference_script: None,
    }
  let tx = Transaction { ..placeholder, inputs: [in_utxo], outputs: [out_utxo] }
  policy_nft.spend(
    Some(datum),
    ApplyClaim { claim_amount: 10_000, nullifier: sample_nullifier },
    own_utxo_ref(),
    tx,
  )
}
