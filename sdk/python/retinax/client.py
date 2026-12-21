from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, Optional

from stellar_sdk import Keypair, Network as StellarNetwork, StrKey, scval
from stellar_sdk import xdr as stellar_xdr
from stellar_sdk.soroban_rpc import GetTransactionStatus, SendTransactionStatus
from stellar_sdk.soroban_server import SorobanServer
from stellar_sdk.transaction_builder import TransactionBuilder


class Network:
    """Common Soroban network presets."""

    LOCAL_RPC = "http://localhost:8000/soroban/rpc"
    TESTNET_RPC = "https://soroban-testnet.stellar.org"
    FUTURENET_RPC = "https://rpc-futurenet.stellar.org"
    MAINNET_RPC = "https://soroban.stellar.org"

    PASSPHRASES = {
        "local": "Standalone Network ; February 2017",
        "testnet": StellarNetwork.TESTNET_NETWORK_PASSPHRASE,
        "futurenet": StellarNetwork.FUTURENET_NETWORK_PASSPHRASE,
        "mainnet": StellarNetwork.PUBLIC_NETWORK_PASSPHRASE,
    }

    @classmethod
    def passphrase(cls, name: str) -> str:
        try:
            return cls.PASSPHRASES[name]
        except KeyError as e:
            raise ValueError(f"unknown network: {name}") from e


def _enum_variant(name: str) -> stellar_xdr.SCVal:
    # Soroban unit enums are encoded as Vec([Symbol(variant)]).
    return stellar_xdr.SCVal.scv_vec([stellar_xdr.SCVal.scv_symbol(name)])


def _address(value: str) -> stellar_xdr.SCVal:
    return scval.to_address(value)


@dataclass
class RetinaXSDK:
    """Minimal Python client for the RetinaX `vision_records` contract.

    This is a small hand-written wrapper (partial) covering the common flows:
    register, add record, grant/revoke access, and read a record. It uses
    `stellar-sdk`'s SorobanServer to simulate, sign and submit invocations.
    """

    rpc_url: str
    network_passphrase: str
    contract_id: str
    signer: Keypair

    def __post_init__(self) -> None:
        self.server = SorobanServer(self.rpc_url)

    @classmethod
    def for_network(
        cls,
        network: str,
        *,
        contract_id: str,
        signer: Keypair,
        rpc_url: Optional[str] = None,
    ) -> "RetinaXSDK":
        defaults = {
            "local": Network.LOCAL_RPC,
            "testnet": Network.TESTNET_RPC,
            "futurenet": Network.FUTURENET_RPC,
            "mainnet": Network.MAINNET_RPC,
        }
        if rpc_url is None:
            try:
                rpc_url = defaults[network]
            except KeyError as e:
                raise ValueError(f"unknown network: {network}") from e
        return cls(
            rpc_url=rpc_url,
            network_passphrase=Network.passphrase(network),
            contract_id=contract_id,
            signer=signer,
        )

    # ---- public API ----

    def register(self, user: str, role: str, name: str) -> Any:
        """Register a user (caller must hold ManageUsers permission)."""
        return self._invoke(
            "register_user",
            [
                _address(self.signer.public_key),
                _address(user),
                _enum_variant(role),
                scval.to_string(name),
            ],
        )

    def add_record(self, *, patient: str, provider: str, record_type: str, data_hash: str) -> Any:
        """Add a vision record. Returns the created record id (u64)."""
        return self._invoke(
            "add_record",
            [
                _address(self.signer.public_key),
                _address(patient),
                _address(provider),
                _enum_variant(record_type),
                scval.to_string(data_hash),
            ],
        )

    def grant_access(
        self,
        *,
        patient: str,
        grantee: str,
        level: str,
        duration_seconds: int,
    ) -> Any:
        """Grant access to a grantee."""
        return self._invoke(
            "grant_access",
            [
                _address(self.signer.public_key),
                _address(patient),
                _address(grantee),
                _enum_variant(level),
                scval.to_uint64(duration_seconds),
            ],
        )

    def revoke_access(self, *, patient: str, grantee: str) -> Any:
        """Revoke a previously granted access."""
        return self._invoke(
            "revoke_access",
            [
                _address(self.signer.public_key),
                _address(patient),
                _address(grantee),
            ],
        )

    def get_record(self, record_id: int) -> Any:
        """Read a record by id."""
        return self._invoke(
            "get_record",
            [
                _address(self.signer.public_key),
                scval.to_uint64(record_id),
            ],
        )

    # ---- internals ----

    def _invoke(self, function_name: str, args: list[stellar_xdr.SCVal]) -> Any:
        source = self.server.load_account(self.signer.public_key)
        tx = (
            TransactionBuilder(
                source_account=source,
                network_passphrase=self.network_passphrase,
                base_fee=100,
            )
            .set_timeout(30)
            .append_invoke_contract_function_op(
                contract_id=self.contract_id,
                function_name=function_name,
                parameters=args,
            )
            .build()
        )

        prepared = self.server.prepare_transaction(tx)
        prepared.sign(self.signer)
        send = self.server.send_transaction(prepared)
        if send.status != SendTransactionStatus.PENDING:
            raise RuntimeError(f"transaction submission failed: {send.status}: {send}")

        tx_hash = send.hash
        deadline = time.time() + 60
        while time.time() < deadline:
            resp = self.server.get_transaction(tx_hash)
            if resp.status == GetTransactionStatus.SUCCESS:
                if resp.result_meta_xdr is None:
                    return None
                # Extract return value from the transaction meta.
                meta = resp.result_meta_xdr
                # Soroban success return value lives on result_meta_xdr; easiest
                # stable path is to read soroban_meta.return_value when present.
                soroban_meta = getattr(meta, "soroban_meta", None)
                if soroban_meta is not None and soroban_meta.return_value is not None:
                    return scval.from_xdr(scval.to_xdr(soroban_meta.return_value)) if False else scval.to_native(soroban_meta.return_value)
                return None
            if resp.status == GetTransactionStatus.FAILED:
                raise RuntimeError(f"transaction failed: {resp}")
            time.sleep(2)

        raise TimeoutError(f"timed out waiting for transaction {tx_hash}")
