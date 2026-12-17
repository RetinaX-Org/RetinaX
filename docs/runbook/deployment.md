# Deployment Runbook

Step-by-step deployment of RetinaX contracts to `local`, `testnet`, `futurenet` and `mainnet`, using the scripts under `scripts/`. For key ceremony and deployer-key handling, see [Deployment Security](../deployment-security.md). For HIPAA-regulated institutions, also follow the [Healthcare Institution Deployment Guide](../compliance/deployment-guide.md).

## 1. Prerequisites

1. Rust toolchain with the `wasm32-unknown-unknown` target
2. Soroban CLI installed, with the network alias configured (`local`, `testnet`, `futurenet` or `mainnet`)
3. A funded deployer key available as the `default` identity
4. Write access to `deployments/`
5. The [pre-deployment checklist](pre-deployment.md) completed

## 2. Deployment Order and Dependencies

`common` and `compliance` are Rust library crates and are **not deployed**. Deploy in this order so that each contract can be initialized with the addresses it needs:

| Step | Contracts | Why here |
|---|---|---|
| 1 | `audit`, `zk_verifier`, `events`, `access_control` | No address dependencies |
| 2 | `identity` | Links to `zk_verifier` for credential checks (`set_zk_verifier`) |
| 3 | `key_manager`, `vault` | `initialize` takes the `identity` address |
| 4 | `vision_records` | Links to `key_manager` and `access_control` after initialization |
| 5 | `clinical_records`, `state_channel` | `initialize` takes the `vision_records` address |
| 6 | `fhir`, `emr_bridge` | Interoperability |
| 7 | `staking`, `timelock`, `treasury`, `governor` | `governor` takes the `staking` and `treasury` addresses; then call `treasury.set_governor` |
| 8 | `analytics`, `ai_integration`, `cross_chain`, `zk_voting`, `metering`, `delegation`, `orchestrator` | Remaining domain contracts |

`./scripts/deploy.sh <network> stack` automates the core contracts: `audit`, `key_manager`, `identity`, `access_control`, `zk_verifier`, `vision_records` and `clinical_records`. It deploys all of them first and only then initializes and links them, so its own order can differ from the table.

## 3. Deploy

### Pre-deployment checks

```bash
cargo test --workspace
./scripts/build_release_artifacts.sh
```

### Per-environment commands

| Environment | Command |
|---|---|
| Local, core stack | `./scripts/deploy.sh local stack` |
| Local, one contract | `./scripts/deploy.sh local vision_records` |
| Testnet | `./scripts/deploy_with_rollback.sh testnet vision_records` |
| Futurenet | `./scripts/deploy_with_rollback.sh futurenet vision_records` |
| Mainnet | `./scripts/deploy_with_rollback.sh mainnet vision_records` |

On success the script prints `DEPLOYMENT_CONTRACT_ID=<CONTRACT_ID>` and writes a descriptor to `deployments/<network>_<contract>.json`. For mainnet, attach the descriptor and checksums to the release ticket.

> **Known limitation:** `deploy.sh --admin <address>` calls `transfer_admin`, which no contract currently exports. Deploy without `--admin`, initialize the contract (section 4), then use the two-step admin handoff (section 6).

## 4. Initialize

| Contract | `initialize` parameters |
|---|---|
| `access_control`, `audit`, `cross_chain`, `delegation`, `emr_bridge`, `events`, `fhir`, `metering`, `vision_records`, `zk_verifier` | `admin` |
| `identity` | `owner` |
| `key_manager`, `vault` | `admin`, `identity_contract` |
| `clinical_records` | `admin`, `vision_records`, `access_control` (optional) |
| `state_channel` | `admin`, `vision_records` |
| `timelock` | `admin`, `min_delay` |
| `staking` | `admin`, `stake_token`, `reward_token`, `reward_rate`, `lock_period` |
| `governor` | `admin`, `staking_contract`, `treasury_contract`, `total_vote_supply` |
| `treasury` | `admin`, `signers`, `threshold` |
| `analytics` | `admin`, `aggregator`, `pub_key`, `priv_key` (optional) |
| `ai_integration` | `admin`, `anomaly_threshold_bps` |
| `orchestrator` | `admin`, `timeout_config` (optional) |
| `zk_voting` | `admin`, `option_count` |

```bash
soroban contract invoke \
  --id <CONTRACT_ID> \
  --source default \
  --network <NETWORK> \
  -- \
  initialize \
  --admin <ADMIN_ADDRESS>
```

## 5. Link Contracts

Point `vision_records` at `access_control` for cross-contract role and permission checks:

```bash
soroban contract invoke \
  --id <VISION_RECORDS_ID> \
  --source default \
  --network <NETWORK> \
  -- \
  set_access_control \
  --admin <ADMIN_ADDRESS> \
  --access_control <ACCESS_CONTROL_ID>
```

`clinical_records` receives the `vision_records` address at initialization:

```bash
soroban contract invoke \
  --id <CLINICAL_RECORDS_ID> \
  --source default \
  --network <NETWORK> \
  -- \
  initialize \
  --admin <ADMIN_ADDRESS> \
  --vision_records <VISION_RECORDS_ID>
```

Deploy both `governor` and `treasury`, and call `treasury.set_governor`, before enabling DAO-controlled spending.

## 6. Admin Handoff

`access_control`, `staking`, `vision_records` and `zk_verifier` use a two-step admin transfer (`propose_admin`, then `accept_admin`).

Step 1 (current admin):

```bash
soroban contract invoke \
  --id <CONTRACT_ID> \
  --source <CURRENT_ADMIN_SOURCE> \
  --network <network> \
  -- \
  propose_admin \
  --current_admin <CURRENT_ADMIN_ADDRESS> \
  --new_admin <NEW_ADMIN_ADDRESS>
```

Step 2 (new admin):

```bash
soroban contract invoke \
  --id <CONTRACT_ID> \
  --source <NEW_ADMIN_SOURCE> \
  --network <network> \
  -- \
  accept_admin \
  --new_admin <NEW_ADMIN_ADDRESS>
```

## 7. Post-Deployment Smoke Tests

Run after each deployed contract:

- [ ] The contract responds to a lightweight read method
- [ ] The admin address is correct
- [ ] The descriptor JSON has the expected `contract_id`, `deployed_at` and `wasm_hash`, and the hash matches the built WASM
- [ ] Links to other contracts are correct
- [ ] Monitoring targets the new contract ID

```bash
soroban contract invoke --id <ACCESS_CONTROL_ID> --source default --network <NETWORK> -- get_admin
soroban contract invoke --id <VISION_RECORDS_ID> --source default --network <NETWORK> -- is_initialized
soroban contract invoke --id <VISION_RECORDS_ID> --source default --network <NETWORK> -- get_access_control
soroban contract invoke --id <CLINICAL_RECORDS_ID> --source default --network <NETWORK> -- get_vision_records_contract
soroban contract invoke --id <TREASURY_ID> --source default --network <NETWORK> -- get_config
```

If any check fails, restore the previous descriptor and review the configuration before using the contract in production workflows.

## 8. Rollback Procedure

Deployed contract IDs keep the bytecode they were deployed with, so rollback means reverting the active contract ID and descriptor to the previous known-good deployment.

1. `./scripts/deploy_with_rollback.sh` restores `deployments/<network>_<contract>.json` from its backup and exits non-zero when verification fails.
2. If problems appear after release:
   1. Find the last known-good contract ID in the descriptor backup, the release notes or the deployment logs.
   2. Restore that descriptor.
   3. Repoint every consumer (backend services, indexers, frontend configuration) to the previous `contract_id`.
   4. Run the smoke tests against it.
   5. Record the incident and its root cause.

## 9. Deployment Script Reference

### `scripts/deploy.sh`

Purpose:
- Build, deploy, optionally initialize, optionally transfer admin, and write descriptor.

Usage:

```bash
./scripts/deploy.sh <network> [contract|stack] [--admin <address>] [--vision-records <contract-id>]
```

Parameters:
- `network`: `local|testnet|futurenet|mainnet`
- `contract`: defaults to `vision_records`
- `--admin`: optional permanent admin address (see the known limitation in section 3)
- `--vision-records`: `vision_records` contract ID, required to initialize `clinical_records`

Key environment assumptions:
- Soroban identity `default` exists and is funded for network
- `target/wasm32-unknown-unknown/release/<contract>.wasm` buildable

On testnet it also backs up `deployments/testnet_<contract>.json`, verifies the deployment, and restores the backup on failure.

### `scripts/migrate.sh`

Purpose:
- Execute and validate schema migrations, rollback, and canary traffic controls.

Usage examples:

```bash
RETINAX_CONTRACT_ID=C... ./scripts/migrate.sh status --network testnet
RETINAX_CONTRACT_ID=C... ./scripts/migrate.sh dry-run --to 3 --network testnet
RETINAX_CONTRACT_ID=C... ./scripts/migrate.sh forward --to 3 --network testnet
RETINAX_CONTRACT_ID=C... ./scripts/migrate.sh rollback --to 2 --network testnet
RETINAX_CONTRACT_ID=C... ./scripts/migrate.sh canary --pct 10 --version 3
```

Key environment variables:
- `RETINAX_CONTRACT_ID` (required unless `--contract` is passed)
- `SOROBAN_RPC_URL` (optional override)

### `scripts/build_release_artifacts.sh`

Purpose:
- Build all contract WASM artifacts and generate `dist/SHA256SUMS.txt`.

Usage:

```bash
./scripts/build_release_artifacts.sh
```

Output:
- `dist/*.wasm`
- `dist/SHA256SUMS.txt`

### `scripts/generate_release_notes.sh`

Purpose:
- Generate release notes using changelog section + artifact checksums.

Usage:

```bash
./scripts/generate_release_notes.sh <version> <tag>
```

Example:

```bash
./scripts/generate_release_notes.sh 1.2.2 v1.2.2
```

### `scripts/prepare_release_version.sh`

Purpose:
- Update workspace version in root `Cargo.toml`.

Usage:

```bash
./scripts/prepare_release_version.sh <semver>
```

Example:

```bash
./scripts/prepare_release_version.sh 1.2.3
```

### `scripts/deploy_with_rollback.sh`

Purpose:
- Environment-agnostic safe deploy wrapper with descriptor backup/restore, output parsing, and post-deploy verification hooks.

Usage:

```bash
./scripts/deploy_with_rollback.sh <network> [contract] [--admin <address>]
```

## 10. CI/CD and Handoff

Recommendations:

1. Gate deployments on build and tests.
2. Use one promotion path (`local -> testnet -> futurenet -> mainnet`).
3. Record contract IDs and WASM checksums in the release notes.
4. Require manual approval for production deployment jobs.

Before marking a deployment complete:

- [ ] Contract IDs are published to all consuming systems
- [ ] Monitoring tracks the new contract IDs
- [ ] Alerts are green for at least one observation window
- [ ] Backups are updated (artifacts, descriptors, checksums)
- [ ] Upgrade and rollback metadata are documented
