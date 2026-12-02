import { Account, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { addPoint, Base8, Fr, mulPointEscalar } from "@zk-kit/baby-jubjub";
import { canonicalField, zkContract, zkOperatorAccount, zkRelayAccount } from "./zk-rounds.mjs";

const bytes = value => Buffer.from(value, "hex");
const asBytes = value => nativeToScVal(bytes(value), { type: "bytes" });
const rpcUrl = "https://soroban-testnet.stellar.org";
const error = (status, message) => ({ status, error: message });
const point = value => value && canonicalField(value.x) && canonicalField(value.y);
const validProof = value => typeof value === "string" && /^[a-f0-9]{512}$/.test(value);
const asU32 = value => nativeToScVal(value, { type: "u32" });
const asU64 = value => nativeToScVal(BigInt(value), { type: "u64" });

const toPoint = value => nativeToScVal({ x: bytes(value.x), y: bytes(value.y) }, {
  type: { x: ["symbol", "bytes"], y: ["symbol", "bytes"] },
});

const ciphertext = value => nativeToScVal(new Map([["c", toPoint(value.c)], ["r", toPoint(value.r)]]), {
  type: ["symbol", null],
});

const serialize = value => JSON.parse(JSON.stringify(value, (_, entry) => {
  if (entry instanceof Uint8Array) return Buffer.from(entry).toString("hex");
  if (typeof entry === "bigint") return entry.toString();
  return entry;
}));

function transaction(account, contract, fee, method, ...args) {
  const source = new Account(account.accountId(), account.sequenceNumber());
  return new TransactionBuilder(source, { fee, networkPassphrase: Networks.TESTNET })
    .addOperation(contract.call(method, ...args)).setTimeout(60).build();
}

async function simulate(server, account, contract, method, ...args) {
  const result = await server.simulateTransaction(transaction(account, contract, "100", method, ...args));
  if (!rpc.Api.isSimulationSuccess(result) || !result.result?.retval) return null;
  return serialize(scValToNative(result.result.retval));
}

async function submit(server, signer, envelope) {
  const prepared = await server.prepareTransaction(envelope);
  prepared.sign(signer);
  const hash = Buffer.from(prepared.hash()).toString("hex");
  const sent = await server.sendTransaction(prepared);
  if (!["PENDING", "DUPLICATE"].includes(sent.status)) return error(503, "Stellar Testnet did not accept the transaction. Try again.");
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const result = await server.getTransaction(hash);
    if (result.status === "SUCCESS") return { transaction: hash, confirmed: true };
    if (result.status === "FAILED") return error(409, "The contract rejected the transaction.");
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return { transaction: hash, confirmed: false };
}

async function withRelayLease(db, work) {
  const owner = crypto.randomUUID();
  const now = Date.now();
  const lease = await db.prepare(`INSERT INTO pilot_zk_relay_lease(singleton, owner, expires_at) VALUES (1, ?, ?)
    ON CONFLICT(singleton) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at
    WHERE pilot_zk_relay_lease.expires_at <= ? RETURNING owner`).bind(owner, now + 45000, now).first();
  if (!lease) return error(429, "Another ballot transaction is being relayed. Try again in a moment.");
  try {
    return await work();
  } finally {
    await db.prepare("DELETE FROM pilot_zk_relay_lease WHERE singleton = 1 AND owner = ?").bind(owner).run();
  }
}

export async function ballotChainState(env, round, nullifier) {
  const relay = zkRelayAccount(env);
  if (!relay) return error(503, "ZK voting relay is awaiting configuration.");
  const contract = new Contract(round.contract);
  try {
    const server = new rpc.Server(rpcUrl, { timeout: 8500 });
    const account = await server.getAccount(relay.publicKey());
    const [ballot, domain, publicKey, currentRevision] = await Promise.all([
      simulate(server, account, contract, "get_ballot", asBytes(round.id)),
      simulate(server, account, contract, "domain"),
      simulate(server, account, contract, "public_key"),
      canonicalField(nullifier) ? simulate(server, account, contract, "current_revision", asBytes(round.id), asBytes(nullifier)) : 0,
    ]);
    return { ballot, domain, publicKey, currentRevision: currentRevision ?? 0 };
  } catch {
    return error(503, "Stellar Testnet is temporarily unavailable.");
  }
}

async function frozenRound(db, id, contract) {
  return db.prepare(`SELECT id, contract, root, opens_at, closes_at FROM pilot_zk_rounds
    WHERE id = ? AND contract = ? AND state = 'frozen'`).bind(id, contract).first();
}

function sameBallot(chain, round) {
  return chain?.root === round.root && Number(chain.opens_at) === round.opens_at && Number(chain.closes_at) === round.closes_at;
}

export async function readPublicBallot(env, id, nullifier) {
  const contract = zkContract(env);
  if (!contract || !canonicalField(id)) return error(404, "Ballot unavailable.");
  const round = await frozenRound(env.DB, id, contract);
  if (!round) return error(404, "Ballot unavailable.");
  const result = await ballotChainState(env, round, nullifier);
  if (result.status) return result;
  if (!sameBallot(result.ballot, round)) return { awaitingChain: true };
  return result;
}

export function decodePublishedShares(ballot) {
  const { count, aggregate, share1, share2 } = ballot;
  if (!Number.isInteger(count) || count < 5 || count > 32 || ![aggregate?.c, share1?.[0], share2?.[0]].every(point)) return null;
  const coordinates = ({ x, y }) => [BigInt("0x" + x), BigInt("0x" + y)];
  const [x, y] = addPoint(coordinates(share1[0]), coordinates(share2[0]));
  const plaintext = addPoint(coordinates(aggregate.c), [Fr.neg(x), y]);
  const reviewStep = mulPointEscalar(Base8, 63n);
  const recuseStep = mulPointEscalar(Base8, 4095n);
  let start = mulPointEscalar(Base8, BigInt(count));
  for (let recuse = 0; recuse <= count; recuse += 1) {
    let current = start;
    for (let review = 0; review <= count - recuse; review += 1) {
      if (current[0] === plaintext[0] && current[1] === plaintext[1]) return [count - review - recuse, review, recuse];
      current = addPoint(current, reviewStep);
    }
    start = addPoint(start, recuseStep);
  }
  return null;
}

export async function manageChainBallot(env, round, body) {
  const operator = zkOperatorAccount(env);
  if (!operator || round.contract !== zkContract(env)) return error(503, "The Testnet voting operator is awaiting configuration.");
  const { action, trustee, proof, partial } = body;
  if (["activate-trustee", "publish-share"].includes(action) && (![1, 2].includes(trustee) || !validProof(proof))) {
    return error(400, "Choose a trustee and supply a valid proof.");
  }
  if (action === "publish-share" && !point(partial)) return error(400, "The trustee's public decryption share is invalid.");
  return withRelayLease(env.DB, async () => {
    try {
      const server = new rpc.Server(rpcUrl, { timeout: 8500 });
      const account = await server.getAccount(operator.publicKey());
      const contract = new Contract(round.contract);
      const send = (method, ...args) => submit(server, operator, transaction(account, contract, "1000", method, ...args));
      const ballotId = asBytes(round.id);
      if (action === "activate-trustee") return await send("activate_trustee", asU32(trustee), asBytes(proof));
      const ballot = await simulate(server, account, contract, "get_ballot", ballotId);
      if (action === "open-on-chain") {
        if (sameBallot(ballot, round)) return ballot.cancelled ? error(409, "This ballot was canceled on Stellar.") : { confirmed: true };
        if (ballot || round.closes_at <= Math.floor(Date.now() / 1000)) return error(409, "This ballot cannot be opened.");
        return await send("open_ballot", ballotId, asBytes(round.root), asU64(round.opens_at), asU64(round.closes_at));
      }
      if (!sameBallot(ballot, round)) return error(409, "The on-chain ballot does not match the frozen voter list.");
      if (action === "cancel-on-chain") return ballot.cancelled ? { confirmed: true } : await send("cancel_ballot", ballotId);
      if (ballot.cancelled || round.closes_at > Math.floor(Date.now() / 1000) || ballot.count < 5) {
        return error(409, "A closed ballot with at least five current votes is required.");
      }
      if (action === "publish-share") {
        if (ballot["share" + trustee]?.length) return error(409, "This trustee share is already on Stellar.");
        return await send("submit_share", ballotId, asU32(trustee), toPoint(partial), asBytes(proof));
      }
      if (ballot.tally?.[0]) return { confirmed: true };
      const tally = decodePublishedShares(ballot);
      if (!tally) return error(409, "Two valid trustee shares are required to finalize the tally.");
      return await send("finalize", ballotId, ...tally.map(asU32));
    } catch {
      return error(409, "Stellar could not prepare the ballot transaction. Check the round status and trustee proofs.");
    }
  });
}

export async function relayBallot(env, body) {
  const contractId = zkContract(env);
  const relay = zkRelayAccount(env);
  if (!contractId || !relay) return error(503, "ZK voting relay is awaiting configuration.");
  const { round: id, nullifier, revision, encrypted, proof } = body;
  if (!canonicalField(id) || !canonicalField(nullifier) || !Number.isInteger(revision) || revision < 1 || revision > 0xffffffff
    || !point(encrypted?.r) || !point(encrypted?.c) || !validProof(proof)) {
    return error(400, "Invalid encrypted ballot.");
  }
  const round = await frozenRound(env.DB, id, contractId);
  const now = Math.floor(Date.now() / 1000);
  if (!round || now < round.opens_at || now >= round.closes_at) return error(409, "This ballot is outside its voting window.");
  return withRelayLease(env.DB, async () => {
    try {
      const server = new rpc.Server(rpcUrl, { timeout: 8500 });
      const contract = new Contract(contractId);
      const account = await server.getAccount(relay.publicKey());
      const chain = await simulate(server, account, contract, "get_ballot", asBytes(id));
      if (!sameBallot(chain, round)) return error(409, "The on-chain ballot does not match the published snapshot.");
      const envelope = transaction(account, contract, "1000", "cast_vote",
        asBytes(id), asBytes(nullifier), asU32(revision), ciphertext(encrypted), asBytes(proof));
      return await submit(server, relay, envelope);
    } catch {
      return error(409, "The ballot proof, revision, or Testnet submission could not be accepted.");
    }
  });
}
