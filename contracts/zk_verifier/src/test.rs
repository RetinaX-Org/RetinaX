#![cfg(test)]

use crate::{Proof, ZkVerifierContract, ZkVerifierContractClient, MAX_BATCH_SIZE};
use soroban_sdk::{testutils::Address as _, Address, BytesN, Env, Vec};

fn setup() -> (Env, ZkVerifierContractClient<'static>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register_contract(None, ZkVerifierContract);
    let client = ZkVerifierContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.initialize(&admin);
    (env, client, admin)
}

fn zero_proof(env: &Env) -> Proof {
    let zero = BytesN::from_array(env, &[0; 32]);
    Proof {
        a: crate::G1Point {
            x: zero.clone(),
            y: zero.clone(),
        },
        b: crate::G2Point {
            x: (zero.clone(), zero.clone()),
            y: (zero.clone(), zero.clone()),
        },
        c: crate::G1Point {
            x: zero.clone(),
            y: zero,
        },
    }
}

fn one_input(env: &Env) -> Vec<BytesN<32>> {
    Vec::from_array(env, [BytesN::from_array(env, &[1; 32])])
}

#[test]
fn verify_batch_rejects_empty_batches() {
    let (env, client, _) = setup();
    let proofs: Vec<Proof> = Vec::new(&env);
    let inputs: Vec<Vec<BytesN<32>>> = Vec::new(&env);

    assert_eq!(
        client.try_verify_batch(&proofs, &inputs),
        Err(Ok(crate::ContractError::EmptyBatch))
    );
}

#[test]
fn verify_batch_rejects_mismatched_lengths_before_loading_key() {
    let (env, client, _) = setup();
    let mut proofs = Vec::new(&env);
    proofs.push_back(zero_proof(&env));
    let inputs: Vec<Vec<BytesN<32>>> = Vec::new(&env);

    assert_eq!(
        client.try_verify_batch(&proofs, &inputs),
        Err(Ok(crate::ContractError::BatchLengthMismatch))
    );
}

#[test]
fn verify_batch_rejects_batches_over_the_limit() {
    let (env, client, _) = setup();
    let mut proofs = Vec::new(&env);
    let mut inputs = Vec::new(&env);
    for _ in 0..=MAX_BATCH_SIZE {
        proofs.push_back(zero_proof(&env));
        inputs.push_back(one_input(&env));
    }

    assert_eq!(
        client.try_verify_batch(&proofs, &inputs),
        Err(Ok(crate::ContractError::BatchTooLarge))
    );
}

#[test]
fn verify_batch_rejects_malformed_proofs_with_typed_error() {
    let (env, client, admin) = setup();
    let mut proofs = Vec::new(&env);
    let mut inputs = Vec::new(&env);
    proofs.push_back(zero_proof(&env));
    inputs.push_back(one_input(&env));

    let zero = BytesN::from_array(&env, &[0; 32]);
    let point = crate::G1Point {
        x: zero.clone(),
        y: zero.clone(),
    };
    let g2 = crate::G2Point {
        x: (zero.clone(), zero.clone()),
        y: (zero.clone(), zero.clone()),
    };
    client.set_verification_key(
        &admin,
        &crate::VerificationKey {
            alpha_g1: point.clone(),
            beta_g2: g2.clone(),
            gamma_g2: g2.clone(),
            delta_g2: g2,
            ic: Vec::from_array(&env, [point]),
        },
    );

    assert_eq!(
        client.try_verify_batch(&proofs, &inputs),
        Err(Ok(crate::ContractError::DegenerateProof))
    );
}
