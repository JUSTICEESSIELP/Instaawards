const contractPattern = /^C[A-Z2-7]{55}$/;
const receiptPattern = /^[a-f0-9]{64}$/;

export async function replayTestnetReceipt(env, session, receiptId, previousContract) {
  if (!session?.roles.includes("head")) return { status: 403, error: "Head of chapters access is required." };
  const target = env.STELLAR_TESTNET_CONTRACT;
  if (!receiptPattern.test(receiptId) || !contractPattern.test(previousContract) || !contractPattern.test(target || "") ||
      target === previousContract) return { status: 409, error: "A different configured Testnet registry is required." };

  const result = await env.DB.prepare(`UPDATE pilot_anchor_jobs SET state = 'pending', contract = NULL, transaction_hash = NULL,
    ledger = NULL, last_error = NULL, lease_owner = NULL, lease_until = 0, next_attempt = 0, attempts = 0, signed_xdr = NULL,
    expires_at = NULL, signer = NULL, proof_xdr = NULL
    WHERE receipt = ? AND state = 'confirmed' AND contract = ? AND lease_until <= ?
      AND EXISTS (SELECT 1 FROM pilot_anchor_proofs WHERE receipt = ? AND contract = ?)
      AND NOT EXISTS (SELECT 1 FROM pilot_anchor_proofs WHERE receipt = ? AND contract = ?)
    RETURNING receipt`)
    .bind(receiptId, previousContract, Date.now(), receiptId, previousContract, receiptId, target).first();
  return result ? { message: "Testnet replay queued. Previous proof retained." }
    : { status: 409, error: "This receipt has no eligible proof to replay." };
}
