import { Address, Contract, Keypair, Networks, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { chapterKey } from "./receipts.mjs";

const rpcUrl = "https://soroban-testnet.stellar.org";
const decodeHex = hex => Uint8Array.from(hex.match(/../g), value => Number.parseInt(value, 16));
const encodeHex = bytes => Buffer.from(bytes).toString("hex");
const hashPattern = /^[a-f0-9]{64}$/;
const retryDelay = 60000;
const maxAttempts = 4;

async function claimAnchor(db, owner, now) {
  return db.prepare(`UPDATE pilot_anchor_jobs SET lease_owner = ?, lease_until = ?
    WHERE receipt = (
      SELECT job.receipt FROM pilot_anchor_jobs AS job JOIN pilot_receipts AS receipt ON receipt.id = job.receipt
      JOIN pilot_projects AS project ON project.id = receipt.project
      WHERE job.state IN ('pending','submitted') AND job.next_attempt <= ? AND (
        job.state = 'submitted' OR receipt.kind = 'intake' OR (
          EXISTS (SELECT 1 FROM pilot_lead_wallets AS wallet WHERE wallet.discord_id = project.referral_by AND wallet.state = 'ready')
          AND EXISTS (SELECT 1 FROM chapter_lead_access AS access WHERE access.discord_id = project.referral_by
            AND access.chapter_id = project.chapter AND access.active = 1)
          AND EXISTS (SELECT 1 FROM pilot_receipts AS original JOIN pilot_anchor_jobs AS anchor ON anchor.receipt = original.id
            WHERE original.project = project.id AND original.kind = 'intake' AND anchor.state = 'confirmed')
        )
      ) ORDER BY job.state = 'submitted' DESC, job.next_attempt, receipt.created_at, receipt.id LIMIT 1
    ) AND NOT EXISTS (
      SELECT 1 FROM pilot_anchor_jobs WHERE lease_until > ?
    ) AND (state = 'submitted' OR NOT EXISTS (
      SELECT 1 FROM pilot_anchor_jobs AS pending WHERE pending.state = 'submitted'
    )) RETURNING *`).bind(owner, now + 45000, now, now).first();
}

function eventProof(result, job, receipt, chapter) {
  const expected = result.events.contractEventsXdr.flat().find(event => {
    if (!event.contractId || StrKey.encodeContract(event.contractId.toXdrObject()) !== job.contract) return false;
    const [name, kind, key] = event.body.v0.topics.map(topic => scValToNative(topic));
    if (name !== "receipt" || kind !== receipt.kind || !(key instanceof Uint8Array) || encodeHex(key) !== receipt.id) return false;
    const { record } = scValToNative(event.body.v0.data) || {};
    return record?.author?.toString() === job.signer && record.digest instanceof Uint8Array
      && encodeHex(record.digest) === receipt.digest && record.ledger === result.ledger
      && (chapter === null ? record.chapter === null : record.chapter instanceof Uint8Array && encodeHex(record.chapter) === chapter);
  });
  return expected ? Buffer.from(expected.toXdr()).toString("base64") : null;
}

const asBytes = hex => nativeToScVal(decodeHex(hex), { type: "bytes" });

async function readActiveSigner(db, receipt) {
  return db.prepare(`SELECT wallet.wallet_id, wallet.provider_address, wallet.stellar_address
    FROM pilot_lead_wallets AS wallet JOIN chapter_lead_access AS access ON access.discord_id = wallet.discord_id
    WHERE wallet.discord_id = ? AND wallet.state = 'ready' AND access.chapter_id = ? AND access.active = 1`)
    .bind(receipt.referral_by, receipt.chapter).first();
}

async function signWithBlockradar(env, wallet, transaction) {
  if (!env.BLOCKRADAR_TESTNET_KEY || wallet.wallet_id !== env.BLOCKRADAR_TESTNET_WALLET) throw Error("Blockradar wallet mismatch");
  const reference = encodeHex(transaction.hash());
  const url = "https://api.blockradar.co/v1/wallets/" + encodeURIComponent(wallet.wallet_id)
    + "/addresses/" + encodeURIComponent(wallet.provider_address) + "/signing/transaction";
  const response = await fetch(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(12000),
    headers: { "x-api-key": env.BLOCKRADAR_TESTNET_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ transaction: transaction.toXDR(), reference }),
  });
  if (!response.ok) throw Error("Blockradar signing failed");
  const { data } = await response.json();
  if (typeof data?.signedTransaction !== "string") throw Error("Blockradar signature missing");
  const signed = TransactionBuilder.fromXDR(data.signedTransaction, Networks.TESTNET);
  const child = Keypair.fromPublicKey(wallet.stellar_address);
  if (signed.source !== wallet.stellar_address || encodeHex(signed.hash()) !== reference
      || !signed.signatures.some(signature => child.verify(signed.hash(), signature.signature))) {
    throw Error("Blockradar changed the expected transaction");
  }
  return signed;
}

async function makeTransaction(server, env, contractId, receipt, chapter) {
  const writer = receipt.kind === "intake" ? Keypair.fromSecret(env.STELLAR_TESTNET_WRITER_SECRET) : null;
  const wallet = writer ? null : await readActiveSigner(env.DB, receipt);
  if (!writer && !wallet) return null;
  const signer = writer ? writer.publicKey() : wallet.stellar_address;
  const account = await server.getAccount(signer);
  const contract = new Contract(contractId);
  const operation = writer
    ? contract.call("anchor_intake", asBytes(receipt.id), asBytes(receipt.digest))
    : contract.call("anchor_referral", asBytes(chapter), Address.fromString(signer).toScVal(), asBytes(receipt.id), asBytes(receipt.digest));
  const transaction = new TransactionBuilder(account, { fee: "1000", networkPassphrase: Networks.TESTNET })
    .addOperation(operation).setTimeout(120).build();
  const unsigned = await server.prepareTransaction(transaction);
  let signed;
  if (writer) {
    unsigned.sign(writer);
    signed = unsigned;
  } else {
    if (!await readActiveSigner(env.DB, receipt)) return null;
    signed = await signWithBlockradar(env, wallet, unsigned);
  }
  return { xdr: signed.toXDR(), hash: encodeHex(signed.hash()), expires: Number(signed.timeBounds.maxTime), signer };
}

async function reconcile(server, db, job, receipt, chapter, owner) {
  const result = await server.getTransaction(job.transaction_hash);
  if (result.status === "SUCCESS") {
    const proof = eventProof(result, job, receipt, chapter);
    const update = db.prepare(`UPDATE pilot_anchor_jobs SET state = ?, ledger = ?, proof_xdr = ?, last_error = ?
      WHERE receipt = ? AND lease_owner = ?`)
      .bind(proof ? "confirmed" : "failed", result.ledger, proof, proof ? null : "Expected contract event missing", receipt.id, owner);
    if (!proof) {
      await update.run();
      return;
    }
    await db.batch([
      update,
      db.prepare(`INSERT INTO pilot_anchor_proofs (receipt, contract, transaction_hash, signer, ledger, event_xdr)
        SELECT receipt, contract, transaction_hash, signer, ledger, proof_xdr FROM pilot_anchor_jobs
          WHERE receipt = ? AND lease_owner = ? AND state = 'confirmed'
        ON CONFLICT (receipt, contract) DO NOTHING`).bind(receipt.id, owner),
    ]);
    return;
  }
  if (result.status === "FAILED" || Number(result.latestLedgerCloseTime) > job.expires_at) {
    const finalAttempt = job.attempts >= maxAttempts;
    await db.prepare(`UPDATE pilot_anchor_jobs SET state = ?, signed_xdr = NULL, last_error = ?
      WHERE receipt = ? AND lease_owner = ?`)
      .bind(finalAttempt ? "failed" : "pending", result.status === "FAILED" ? "Testnet transaction failed" : "Testnet transaction expired", receipt.id, owner).run();
    return;
  }
  const stillAuthorized = receipt.kind === "intake" || Boolean(await readActiveSigner(db, receipt));
  if (stillAuthorized && Date.now() < job.expires_at * 1000) {
    const transaction = TransactionBuilder.fromXDR(job.signed_xdr, Networks.TESTNET);
    await server.sendTransaction(transaction);
  }
}

export async function processReceiptAnchor(env) {
  const { DB: db, STELLAR_TESTNET_CONTRACT: contract, STELLAR_TESTNET_WRITER_SECRET: secret } = env;
  if (!contract || !secret) return;
  const owner = crypto.randomUUID();
  const job = await claimAnchor(db, owner, Date.now());
  if (!job) return;
  try {
    const receipt = await db.prepare(`SELECT receipt.id, receipt.digest, receipt.kind, project.chapter, project.referral_by
      FROM pilot_receipts AS receipt JOIN pilot_projects AS project ON project.id = receipt.project WHERE receipt.id = ?`)
      .bind(job.receipt).first();
    if (!receipt || !hashPattern.test(receipt.id) || !hashPattern.test(receipt.digest)) throw new Error("Invalid anchor receipt");
    const server = new rpc.Server(rpcUrl, { timeout: 8000 });
    const chapter = receipt.kind === "referral" ? await chapterKey(receipt.chapter) : null;
    if (job.state === "submitted") {
      // Retain the original envelope and query its transaction before any retry.
      await reconcile(server, db, job, receipt, chapter, owner);
      return;
    }
    const transaction = await makeTransaction(server, env, contract, receipt, chapter);
    if (!transaction) return;
    const persisted = await db.prepare(`UPDATE pilot_anchor_jobs SET state = 'submitted', contract = ?, signer = ?,
      transaction_hash = ?, signed_xdr = ?, expires_at = ?, attempts = attempts + 1, last_error = NULL
      WHERE receipt = ? AND lease_owner = ? RETURNING *`)
      .bind(contract, transaction.signer, transaction.hash, transaction.xdr, transaction.expires, receipt.id, owner).first();
    if (persisted) await reconcile(server, db, persisted, receipt, chapter, owner);
  } catch {
    console.warn("Stellar receipt anchor will be retried");
    await db.prepare("UPDATE pilot_anchor_jobs SET last_error = ? WHERE receipt = ? AND lease_owner = ?")
      .bind("Testnet signing or RPC unavailable", job.receipt, owner).run();
  } finally {
    await db.prepare(`UPDATE pilot_anchor_jobs SET lease_owner = NULL, lease_until = 0, next_attempt = ?
      WHERE receipt = ? AND lease_owner = ?`).bind(Date.now() + retryDelay, job.receipt, owner).run();
  }
}
