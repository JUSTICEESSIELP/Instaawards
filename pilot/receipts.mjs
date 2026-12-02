const encoder = new TextEncoder();

const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
export const randomHex = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async value => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))));
export const chapterKey = chapter => sha256("Instawards Testnet chapter v1:" + chapter);
export const ballotProjectKey = async (intakeDigest, nonce) => "00" + (await sha256("Instawards ZK project v1:" + intakeDigest + ":" + nonce)).slice(2);

export async function createReceipt(kind, record, createdAt) {
  const id = randomHex();
  const payload = JSON.stringify({ version: 1, kind, id, salt: randomHex(), record });
  const digest = await sha256(payload);
  return { id, digest, payload, createdAt, kind };
}

export function queueReceipt(db, receipt, matchSql, ...matchArgs) {
  const { id, kind, digest, payload, createdAt } = receipt;
  return [
    db.prepare(`INSERT INTO pilot_receipts (id, project, kind, digest, payload, created_at)
      SELECT ?, project.id, ?, ?, ?, ? FROM pilot_projects AS project WHERE ${matchSql}`)
      .bind(id, kind, digest, payload, createdAt, ...matchArgs),
    db.prepare("INSERT INTO pilot_anchor_jobs (receipt) SELECT id FROM pilot_receipts WHERE id = ?").bind(id),
  ];
}

export const receiptOverview = ({ id, kind, digest, state, contract, transaction_hash, ledger, created_at }) => ({
  id, kind, digest, state, contract, transactionHash: transaction_hash, ledger, createdAt: created_at,
});

export async function getReceipt(db, session, id) {
  if (!session || !/^[a-f0-9]{64}$/.test(id)) return null;
  const receipt = await db.prepare(`SELECT receipt.*, job.state, job.contract, job.transaction_hash, job.ledger, job.signer, job.proof_xdr,
      project.applicant, project.chapter, project.status
    FROM pilot_receipts AS receipt JOIN pilot_anchor_jobs AS job ON job.receipt = receipt.id
    JOIN pilot_projects AS project ON project.id = receipt.project WHERE receipt.id = ?`).bind(id).first();
  if (!receipt) return null;
  const staff = session.roles.includes("head") || session.chapterIds.includes(receipt.chapter);
  const funded = receipt.status === "funded" && session.fundedProjectIds.includes(receipt.project);
  const applicant = receipt.kind === "intake" && receipt.applicant === session.id;
  if (!staff && !funded && !applicant) return null;
  const proofHistory = await db.prepare(`SELECT contract, transaction_hash AS transactionHash, signer, ledger, event_xdr AS eventXdr
    FROM pilot_anchor_proofs WHERE receipt = ? ORDER BY ledger DESC`).bind(receipt.id).all();
  return { ...receiptOverview(receipt), payload: receipt.payload, proofs: proofHistory.results };
}
