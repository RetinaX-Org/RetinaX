mod common;

use common::setup_test_env;
use soroban_sdk::{testutils::Address as _, Address, String};
use vision_records::{ContractError, RecordType, Role};

fn setup_record() -> (common::TestContext, Address, Address, u64) {
    let ctx = setup_test_env();
    let patient = Address::generate(&ctx.env);
    let provider = Address::generate(&ctx.env);
    ctx.client.register_user(
        &ctx.admin,
        &patient,
        &Role::Patient,
        &String::from_str(&ctx.env, "Patient"),
    );
    ctx.client.register_user(
        &ctx.admin,
        &provider,
        &Role::Optometrist,
        &String::from_str(&ctx.env, "Provider"),
    );
    let record_id = ctx.client.add_record(
        &provider,
        &patient,
        &provider,
        &RecordType::Examination,
        &String::from_str(&ctx.env, "QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWnPbdG"),
    );
    (ctx, patient, provider, record_id)
}

#[test]
fn patient_reads_own_record_log() {
    let (ctx, patient, _provider, record_id) = setup_record();
    let page = ctx
        .client
        .get_record_audit_log(&patient, &record_id, &0, &10);
    assert!(!page.entries.is_empty());
    assert!(page.entries.iter().all(|e| e.record_id == Some(record_id)));
}

#[test]
fn admin_reads_any_record_log() {
    let (ctx, _patient, _provider, record_id) = setup_record();
    let page = ctx
        .client
        .get_record_audit_log(&ctx.admin, &record_id, &0, &10);
    assert!(!page.entries.is_empty());
}

#[test]
fn stranger_is_denied_record_and_patient_logs() {
    let (ctx, patient, provider, record_id) = setup_record();
    let stranger = Address::generate(&ctx.env);
    assert_eq!(
        ctx.client
            .try_get_record_audit_log(&stranger, &record_id, &0, &10),
        Err(Ok(ContractError::AccessDenied))
    );
    // The treating provider is not the patient, so is denied too.
    assert_eq!(
        ctx.client
            .try_get_record_audit_log(&provider, &record_id, &0, &10),
        Err(Ok(ContractError::AccessDenied))
    );
    assert_eq!(
        ctx.client
            .try_get_patient_audit_log(&stranger, &patient, &0, &10),
        Err(Ok(ContractError::AccessDenied))
    );
}

#[test]
fn patient_log_paginates_with_cursor() {
    let (ctx, patient, _provider, _record_id) = setup_record();
    let all = ctx
        .client
        .get_patient_audit_log(&patient, &patient, &0, &100);
    assert!(all.entries.len() >= 2);

    let mut cursor = 0u64;
    let mut seen = soroban_sdk::Vec::new(&ctx.env);
    loop {
        let page = ctx
            .client
            .get_patient_audit_log(&patient, &patient, &cursor, &1);
        assert!(page.entries.len() <= 1);
        for e in page.entries.iter() {
            assert!(seen.is_empty() || e.id > seen.last().unwrap().id);
            seen.push_back(e);
        }
        match page.next_cursor {
            Some(next) => cursor = next,
            None => break,
        }
    }
    assert_eq!(seen.len(), all.entries.len());
}
