import { poseidon2 } from "poseidon-lite/poseidon2";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { ballotProjectKey, randomHex } from "./receipts.mjs";

const fieldOrder = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const treeDepth = 8;
const minimumEnrollments = 5;
const maximumEnrollments = 32;
const hexField = value => BigInt(value).toString(16).padStart(64, "0");
export const canonicalField = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value) && BigInt("0x" + value) < fieldOrder;
const scopedStaff = session => session?.roles.some(role => role === "head" || role === "lead");
const head = session => session.roles.includes("head");
const error = (status, message) => ({ status, error: message });
const nowSeconds = () => Math.floor(Date.now() / 1000);

export function zkContract(env) {
  return env.STELLAR_ZK_BALLOTS_ENABLED === "true" && StrKey.isValidContract(env.STELLAR_ZK_TESTNET_CONTRACT || "")
    ? env.STELLAR_ZK_TESTNET_CONTRACT : null;
}

export function zkCustody(env) {
  return zkContract(env) && env.STELLAR_ZK_CUSTODY_MODE === "single-operator" ? "single-operator" : null;
}

export function treeRoot(commitments) {
  let level = Array.from({ length: 2 ** treeDepth }, (_, index) => commitments[index] ? BigInt("0x" + commitments[index]) : 0n);
  while (level.length > 1) {
    const parents = [];
    for (let i = 0; i < level.length; i += 2) parents.push(poseidon2([level[i], level[i + 1]]));
    level = parents;
  }
  return hexField(level[0]);
}

async function findRound(db, project, contract) {
  return db.prepare(`SELECT round.* FROM pilot_zk_rounds AS round
    WHERE round.project = ? AND round.contract = ? AND round.state != 'cancelled'`).bind(project, contract).first();
}

export async function reviewZkSelection(env, project, readChain) {
  const contract = zkContract(env);
  const round = await env.DB.prepare(`SELECT id, contract, state, closes_at FROM pilot_zk_rounds
    WHERE project = ? AND state != 'cancelled'`).bind(project).first();
  if (!round) {
    return contract ? error(409, "Start and finalize encrypted voting before recording this selection.") : { roundId: null };
  }
  if (contract !== round.contract) return error(503, "The ZK ballot configuration is unavailable.");
  if (round.state !== "frozen" || round.closes_at > nowSeconds()) {
    return error(409, "Wait for encrypted voting to close before recording this selection.");
  }
  const chain = await readChain(env, round.id);
  if (chain.status && chain.status >= 500) return chain;
  if (chain.ballot?.cancelled || !chain.ballot?.tally?.[0]) {
    return error(409, "This selection is awaiting its verified ZK tally.");
  }
  return { roundId: round.id };
}

async function activeLeadCount(db, roundId) {
  return db.prepare(`SELECT COUNT(*) AS total FROM pilot_zk_enrollments AS enrollment
    WHERE round = ? AND EXISTS (SELECT 1 FROM chapter_lead_access WHERE discord_id = enrollment.discord_id AND active = 1)`)
    .bind(roundId).first();
}

export async function readZkRound(env, session, project) {
  const contract = zkContract(env);
  if (!contract) return error(404, "ZK voting is awaiting configuration.");
  if (!scopedStaff(session)) return error(403, "Chapter workspace access is required.");
  const round = await findRound(env.DB, project, contract);
  if (!round) {
    const last = await env.DB.prepare(`SELECT cancellation_reason AS reason FROM pilot_zk_rounds
      WHERE project = ? AND state = 'cancelled' ORDER BY opens_at DESC LIMIT 1`).bind(project).first();
    return { contract, custody: zkCustody(env), round: null, canManage: head(session), lastCancellation: last?.reason ?? null };
  }
  const enrolled = session.roles.includes("lead")
    && Boolean(await env.DB.prepare("SELECT 1 FROM pilot_zk_enrollments WHERE round = ? AND discord_id = ?").bind(round.id, session.id).first());
  return {
    contract, custody: zkCustody(env), canManage: head(session), canOperate: head(session) && Boolean(zkOperatorAccount(env)), enrolled,
    round: {
      id: round.id, state: round.state, opensAt: round.opens_at, closesAt: round.closes_at,
      root: round.root, commitments: round.commitments ? JSON.parse(round.commitments) : null,
      intakeDigest: round.intake_digest, versionNonce: round.version_nonce,
      enrolledCount: round.commitments ? JSON.parse(round.commitments).length : (await activeLeadCount(env.DB, round.id)).total,
    },
  };
}

export async function manageZkRound(env, session, body, readChain, writeChain) {
  const contract = zkContract(env);
  if (!contract) return error(404, "ZK voting is awaiting configuration.");
  if (!scopedStaff(session)) return error(403, "Chapter workspace access is required.");
  const db = env.DB;
  const { action, project } = body;
  if (typeof project !== "string" || !/^IA-[A-Z0-9]{8,32}$/.test(project)) return error(400, "Invalid project.");
  const round = await findRound(db, project, contract);
  const now = nowSeconds();

  if (["open-on-chain", "activate-trustee", "publish-share", "finalize-on-chain", "cancel-on-chain"].includes(action)) {
    if (!head(session)) return error(403, "Head of chapters access is required.");
    if (!round || round.state !== "frozen") return error(409, "Freeze the voter list before managing the ballot on Stellar.");
    if (!zkOperatorAccount(env)) return error(503, "The Testnet voting operator is awaiting configuration.");
    return writeChain(env, round, body);
  }

  if (action === "create") {
    if (!head(session)) return error(403, "Head of chapters access is required.");
    if (round) return error(409, "This project already has a ZK ballot.");
    const { opensAt, closesAt } = body;
    if (!Number.isSafeInteger(opensAt) || !Number.isSafeInteger(closesAt) || opensAt <= now || closesAt <= opensAt || closesAt - opensAt > 604800) {
      return error(400, "Choose a future opening time and a closing time within seven days.");
    }
    const version = await db.prepare("SELECT digest FROM pilot_receipts WHERE project = ? AND kind = 'intake'").bind(project).first();
    if (!version) return error(409, "This project is unavailable for enrollment.");
    const nonce = randomHex();
    const id = await ballotProjectKey(version.digest, nonce);
    const inserted = await db.prepare(`INSERT OR IGNORE INTO pilot_zk_rounds
      (id, project, intake_digest, contract, opens_at, closes_at, created_by, version_nonce)
      SELECT ?, project.id, receipt.digest, ?, ?, ?, ?, ? FROM pilot_projects AS project
      JOIN pilot_receipts AS receipt ON receipt.project = project.id AND receipt.kind = 'intake'
      WHERE project.id = ? AND receipt.digest = ? AND project.status IN ('received', 'review') RETURNING id`)
      .bind(id, contract, opensAt, closesAt, session.id, nonce, project, version.digest).first();
    return inserted ? { message: "ZK ballot enrollment opened." } : error(409, "This project is unavailable for enrollment.");
  }

  if (action === "record-cancellation") {
    if (!head(session)) return error(403, "Head of chapters access is required.");
    if (!round) return error(409, "There is no active ballot.");
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!reason || reason.length > 300) return error(400, "Enter a cancellation reason within 300 characters.");
    if (round.state === "frozen") {
      const chain = await readChain(env, round.id);
      if (chain.status) return chain;
      if (!chain.ballot?.cancelled && !chain.awaitingChain) return error(409, "Cancel the ballot on Stellar first.");
      if (chain.awaitingChain && now < round.closes_at) return error(409, "Wait for the unopened on-chain ballot window to expire.");
    }
    const cancelled = await db.prepare(`UPDATE pilot_zk_rounds SET state = 'cancelled', cancellation_reason = ?
      WHERE id = ? AND state = ? RETURNING id`).bind(reason, round.id, round.state).first();
    return cancelled ? { message: "Cancellation recorded." } : error(409, "The ballot changed while recording cancellation.");
  }

  if (!round || round.state !== "enrollment" || now >= round.opens_at) return error(409, "Enrollment is closed.");
  if (action === "enroll") {
    if (!session.roles.includes("lead")) return error(403, "An active chapter lead must enroll.");
    if (zkCustody(env) === "single-operator" && body.custodyAcknowledged !== true) {
      return error(400, "Acknowledge who holds the ballot decryption keys before enrolling.");
    }
    const commitment = body.commitment;
    if (!canonicalField(commitment) || BigInt("0x" + commitment) === 0n) return error(400, "Invalid voting credential commitment.");
    const accepted = await db.prepare(`INSERT OR IGNORE INTO pilot_zk_enrollments (round, discord_id, commitment)
      SELECT ?, ?, ? FROM pilot_zk_rounds AS election WHERE election.id = ? AND state = 'enrollment' AND opens_at > ?
      AND EXISTS (SELECT 1 FROM chapter_lead_access WHERE discord_id = ? AND active = 1) RETURNING commitment`)
      .bind(round.id, session.id, commitment, round.id, now, session.id).first();
    const current = accepted || await db.prepare("SELECT commitment FROM pilot_zk_enrollments WHERE round = ? AND discord_id = ?")
      .bind(round.id, session.id).first();
    return current?.commitment === commitment
      ? { message: "Your voting credential is registered." } : error(409, "A credential is already registered or this commitment is in use.");
  }

  if (action === "freeze") {
    if (!head(session)) return error(403, "Head of chapters access is required.");
    const readCommitments = `SELECT commitment FROM pilot_zk_enrollments AS enrollment WHERE round = ?
      AND EXISTS (SELECT 1 FROM chapter_lead_access WHERE discord_id = enrollment.discord_id AND active = 1)
      ORDER BY commitment`;
    const commitments = (await db.prepare(readCommitments).bind(round.id).all()).results.map(row => row.commitment);
    if (commitments.length < minimumEnrollments || commitments.length > maximumEnrollments) {
      return error(409, "Register between five and 32 eligible leads before freezing the ballot.");
    }
    const snapshot = JSON.stringify(commitments);
    const frozen = await db.prepare(`UPDATE pilot_zk_rounds SET state = 'frozen', root = ?, commitments = ?
      WHERE id = ? AND state = 'enrollment' AND opens_at > ?
      AND (SELECT json_group_array(commitment) FROM (${readCommitments})) = ? RETURNING id`)
      .bind(treeRoot(commitments), snapshot, round.id, now, round.id, snapshot).first();
    return frozen ? { message: "Eligibility snapshot frozen. The ballot is ready for its on-chain setup." }
      : error(409, "Enrollment changed while the snapshot was being prepared.");
  }

  return error(400, "Unknown ballot action.");
}

export function zkRelayAccount(env) {
  if (!zkContract(env) || !StrKey.isValidEd25519SecretSeed(env.STELLAR_ZK_TESTNET_RELAY_SECRET || "")) return null;
  return Keypair.fromSecret(env.STELLAR_ZK_TESTNET_RELAY_SECRET);
}

export function zkOperatorAccount(env) {
  const relay = zkRelayAccount(env);
  const seed = env.STELLAR_ZK_TESTNET_OPERATOR_SECRET || "";
  if (!relay || !StrKey.isValidEd25519SecretSeed(seed)) return null;
  const operator = Keypair.fromSecret(seed);
  return operator.publicKey() === relay.publicKey() ? null : operator;
}
