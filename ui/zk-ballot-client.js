import { addPoint, Base8, mulPointEscalar } from "@zk-kit/baby-jubjub";
import { poseidon1 } from "poseidon-lite/poseidon1";
import { poseidon2 } from "poseidon-lite/poseidon2";
import { poseidon3 } from "poseidon-lite/poseidon3";
import { groth16 } from "snarkjs";

const weights = [1n, 64n, 4096n];
const scalarHash = /^[a-f0-9]{64}$/;
const hex = value => BigInt(value).toString(16).padStart(64, "0");
const unhex = value => BigInt("0x" + value);
const byteScalar = bytes => bytes.reduce((value, byte) => (value << 8n) + BigInt(byte), 0n);
const point = ([x, y]) => ({ x: hex(x), y: hex(y) });
const secretKey = round => "instawards-zk-voting-secret:" + round;

function randomScalar() {
  let scalar;
  do {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    bytes[0] &= 3;
    scalar = byteScalar(bytes);
  } while (!scalar);
  return scalar;
}

export function createCredential(round) {
  const key = secretKey(round);
  const stored = localStorage.getItem(key);
  if (stored && !scalarHash.test(stored)) throw new Error("The saved voting credential is corrupt.");
  const secret = stored ? unhex(stored) : randomScalar();
  if (!stored) localStorage.setItem(key, hex(secret));
  return hex(poseidon1([secret]));
}

export function hasCredential(round) {
  const saved = localStorage.getItem(secretKey(round));
  return Boolean(saved && scalarHash.test(saved));
}

function membership(leaves, secret) {
  const commitment = hex(poseidon1([secret]));
  let leafIndex = leaves.indexOf(commitment);
  if (leafIndex < 0) throw new Error("This device’s credential is outside the frozen voter list.");
  let level = Array.from({ length: 256 }, (_, index) => leaves[index] ? unhex(leaves[index]) : 0n);
  const pathElements = [];
  const pathIndices = [];
  for (let depth = 0; depth < 8; depth += 1) {
    pathElements.push(level[leafIndex ^ 1]);
    pathIndices.push(leafIndex & 1);
    leafIndex >>= 1;
    const parents = [];
    for (let i = 0; i < level.length; i += 2) parents.push(poseidon2([level[i], level[i + 1]]));
    level = parents;
  }
  return { root: level[0], pathElements, pathIndices };
}

function encodeProof(proof) {
  const g1 = values => values.slice(0, 2).map(hex).join("");
  const g2 = [proof.pi_b[0][1], proof.pi_b[0][0], proof.pi_b[1][1], proof.pi_b[1][0]].map(hex).join("");
  return g1(proof.pi_a) + g2 + g1(proof.pi_c);
}

export async function votePrivately(round, snapshot, choice, status = () => {}) {
  if (!Object.hasOwn(weights, choice)) throw new Error("Choose one ballot option.");
  if (!hasCredential(round.id)) throw new Error("Your voting credential is on another device.");
  const secret = unhex(localStorage.getItem(secretKey(round.id)));
  const domain = unhex(snapshot.domain);
  const project = unhex(round.id);
  const { root, pathElements, pathIndices } = membership(round.commitments, secret);
  if (hex(root) !== round.root) throw new Error("The published voter snapshot does not match the ballot.");
  const nullifier = poseidon3([secret, domain, project]);
  const current = await fetch("/api/zk/chain?" + new URLSearchParams({
    round: round.id, nullifier: hex(nullifier),
  }), { credentials: "omit", cache: "no-store" });
  const state = await current.json();
  if (!current.ok || state.awaitingChain || state.domain !== snapshot.domain) {
    throw new Error(state.error || "The on-chain ballot is unavailable.");
  }
  const revision = Number(state.currentRevision) + 1;
  const randomness = randomScalar();
  const pk = [unhex(snapshot.publicKey.x), unhex(snapshot.publicKey.y)];
  const r = mulPointEscalar(Base8, randomness);
  const c = addPoint(mulPointEscalar(pk, randomness), mulPointEscalar(Base8, weights[choice]));
  const signals = [root, domain, project, nullifier, revision, pk[0], pk[1], r[0], r[1], c[0], c[1]];
  const witness = {
    secret: secret.toString(), pathElements: pathElements.map(String), pathIndices: pathIndices.map(String),
    choice: String(choice), randomness: randomness.toString(), root: root.toString(), domain: domain.toString(),
    project: project.toString(), nullifier: nullifier.toString(), revision: String(revision),
    pkX: pk[0].toString(), pkY: pk[1].toString(), rX: r[0].toString(), rY: r[1].toString(), cX: c[0].toString(), cY: c[1].toString(),
  };
  status("Generating your ballot proof on this device…");
  const result = await groth16.fullProve(witness, "/zk/ballot.wasm", "/zk/ballot.zkey", undefined, undefined, { singleThread: true });
  if (result.publicSignals.length !== signals.length || result.publicSignals.some((value, index) => value !== String(signals[index]))) {
    throw new Error("The proof artifacts do not match the ballot contract.");
  }

  status("Submitting the encrypted ballot to Stellar Testnet…");
  const relayed = await fetch("/api/zk/relay", {
    method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ round: round.id, nullifier: hex(nullifier), revision, encrypted: { r: point(r), c: point(c) }, proof: encodeProof(result.proof) }),
  });
  const payload = await relayed.json();
  if (!relayed.ok) throw new Error(payload.error || "The ballot could not be submitted.");
  return payload;
}
