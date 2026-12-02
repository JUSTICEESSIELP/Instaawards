CREATE TABLE pilot_anchor_proofs (
  receipt TEXT NOT NULL REFERENCES pilot_receipts (id),
  contract TEXT NOT NULL,
  transaction_hash TEXT NOT NULL UNIQUE,
  signer TEXT NOT NULL,
  ledger INTEGER NOT NULL,
  event_xdr TEXT NOT NULL,
  PRIMARY KEY (receipt, contract)
);

INSERT INTO pilot_anchor_proofs (receipt, contract, transaction_hash, signer, ledger, event_xdr)
SELECT receipt, contract, transaction_hash, signer, ledger, proof_xdr FROM pilot_anchor_jobs
WHERE state = 'confirmed' AND proof_xdr IS NOT NULL;
