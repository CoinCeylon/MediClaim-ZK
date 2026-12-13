use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/interval
use aiken/primitive/bytearray
use cardano/address.{VerificationKey}
use cardano/assets.{lovelace_of}
use cardano/transaction.{NoDatum, Output, OutputReference, Transaction, placeholder}

pub type ClaimEscrowDatum {
  insurer_pkh: VerificationKeyHash,
  hospital_pkh: VerificationKeyHash,
  policy_id_ref: ByteArray,
  max_payout_lovelace: Int,
  deadline_posix: Int,
}

pub type ClaimEscrowRedeemer {
  SettleClaim {
    claim_id: ByteArray,
    zk_proof_hash: ByteArray,
    nullifier: ByteArray,
    payout_lovelace: Int,
  }
  RefundExpired
}

fn is_non_zero_hash32(bytes: ByteArray) -> Bool {
  bytearray.length(bytes) == 32 && bytes != #"0000000000000000000000000000000000000000000000000000000000000000"
}

fn paid_to_pkh(outputs: List<Output>, pkh: VerificationKeyHash) -> Int {
  list.foldl(
    outputs,
    0,
    fn(out, acc) {
      when out.address.payment_credential is {
        VerificationKey(addr_pkh) ->
          if addr_pkh == pkh {
            acc + lovelace_of(out.value)
          } else {
            acc
          }
        _ -> acc
      }
    },
  )
}

validator claim_escrow {
  spend(
    datum_opt: Option<ClaimEscrowDatum>,
    redeemer: ClaimEscrowRedeemer,
    _utxo: OutputReference,
    tx: Transaction,
  ) {
    expect Some(datum) = datum_opt

    when redeemer is {
      SettleClaim { claim_id, zk_proof_hash, nullifier, payout_lovelace } -> {
        let valid_claim_id = bytearray.length(claim_id) > 0
        let valid_proof = is_non_zero_hash32(zk_proof_hash)
        let valid_nullifier = is_non_zero_hash32(nullifier)
        let valid_amount =
          payout_lovelace > 0 && payout_lovelace <= datum.max_payout_lovelace
        let hospital_paid =
          paid_to_pkh(tx.outputs, datum.hospital_pkh) >= payout_lovelace
        let before_deadline =
          interval.is_entirely_before(tx.validity_range, datum.deadline_posix)

        valid_claim_id && valid_proof && valid_nullifier && valid_amount && hospital_paid && before_deadline
      }

      RefundExpired -> {
        let insurer_signed =
          list.has(tx.extra_signatories, datum.insurer_pkh)
        let after_deadline =
          interval.is_entirely_after(tx.validity_range, datum.deadline_posix)
        insurer_signed && after_deadline
      }
    }
  }

  else(_) {
    fail
  }
}

const test_insurer: VerificationKeyHash =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const test_hospital: VerificationKeyHash =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const valid_proof_hash: ByteArray =
  #"1111111111111111111111111111111111111111111111111111111111111111"

const valid_nullifier: ByteArray =
  #"2222222222222222222222222222222222222222222222222222222222222222"

fn sample_datum() -> ClaimEscrowDatum {
  ClaimEscrowDatum {
    insurer_pkh: test_insurer,
    hospital_pkh: test_hospital,
    policy_id_ref: #"504f4c2d534c2d32303438",
    max_payout_lovelace: 50_000_000,
    deadline_posix: 2_000_000_000_000,
  }
}

fn sample_utxo() -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000001",
    output_index: 0,
  }
}

test settle_valid_claim() {
  let datum = sample_datum()
  let hospital_output =
    Output {
      address: address.from_verification_key(test_hospital),
      value: assets.from_lovelace(12_500_000),
      datum: NoDatum,
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [hospital_output],
      validity_range: interval.before(1_900_000_000_000),
    }
  let redeemer =
    SettleClaim {
      claim_id: #"434c4d2d303031",
      zk_proof_hash: valid_proof_hash,
      nullifier: valid_nullifier,
      payout_lovelace: 12_500_000,
    }
  claim_escrow.spend(Some(datum), redeemer, sample_utxo(), tx)
}

test reject_empty_proof_hash() fail {
  let datum = sample_datum()
  let hospital_output =
    Output {
      address: address.from_verification_key(test_hospital),
      value: assets.from_lovelace(12_500_000),
      datum: NoDatum,
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [hospital_output],
      validity_range: interval.before(1_900_000_000_000),
    }
  let redeemer =
    SettleClaim {
      claim_id: #"434c4d2d303031",
      zk_proof_hash: #"0000000000000000000000000000000000000000000000000000000000000000",
      nullifier: valid_nullifier,
      payout_lovelace: 12_500_000,
    }
  claim_escrow.spend(Some(datum), redeemer, sample_utxo(), tx)
}

test reject_over_limit_payout() fail {
  let datum = sample_datum()
  let hospital_output =
    Output {
      address: address.from_verification_key(test_hospital),
      value: assets.from_lovelace(60_000_000),
      datum: NoDatum,
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [hospital_output],
      validity_range: interval.before(1_900_000_000_000),
    }
  let redeemer =
    SettleClaim {
      claim_id: #"434c4d2d303031",
      zk_proof_hash: valid_proof_hash,
      nullifier: valid_nullifier,
      payout_lovelace: 60_000_000,
    }
  claim_escrow.spend(Some(datum), redeemer, sample_utxo(), tx)
}

test reject_wrong_recipient() fail {
  let datum = sample_datum()
  let wrong_output =
    Output {
      address: address.from_verification_key(test_insurer),
      value: assets.from_lovelace(12_500_000),
      datum: NoDatum,
      reference_script: None,
    }
  let tx =
    Transaction {
      ..placeholder,
      outputs: [wrong_output],
      validity_range: interval.before(1_900_000_000_000),
    }
  let redeemer =
    SettleClaim {
      claim_id: #"434c4d2d303031",
      zk_proof_hash: valid_proof_hash,
      nullifier: valid_nullifier,
      payout_lovelace: 12_500_000,
    }
  claim_escrow.spend(Some(datum), redeemer, sample_utxo(), tx)
}

test refund_after_deadline() {
  let datum = sample_datum()
  let tx =
    Transaction {
      ..placeholder,
      extra_signatories: [test_insurer],
      validity_range: interval.after(2_100_000_000_000),
    }
  claim_escrow.spend(Some(datum), RefundExpired, sample_utxo(), tx)
}
