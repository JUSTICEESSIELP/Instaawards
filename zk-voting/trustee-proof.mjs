import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { groth16 } from "snarkjs";
import { createPrimitives, hex32, packProof, randomScalar, shareInput } from "./prover.mjs";

const args = process.argv.slice(2);
if (args[0] === "--new") {
  const [, output, trusteeNumber] = args;
  if (!output || !["1", "2"].includes(trusteeNumber) || args.length !== 3) {
    throw Error("Usage: node trustee-proof.mjs --new NEW_PRIVATE_KEY_JSON TRUSTEE_NUMBER");
  }
  await writeFile(output, JSON.stringify({ trustee: Number(trusteeNumber), scalar: randomScalar() }) + "\n", { flag: "wx", mode: 0o600 });
  console.log("Created the trustee's private key file with owner-only permissions.");
  process.exit(0);
}
const custody = args[0] === "--custody";
const [keyPath, artifacts, x, y, ...extra] = custody ? [args[1], ...args.slice(3)] : args;
const fieldHex = /^[a-f0-9]{64}$/;
if (!keyPath || !artifacts || extra.length || (x !== undefined && (!fieldHex.test(x) || !fieldHex.test(y)))) {
  throw Error("Usage: node trustee-proof.mjs PRIVATE_KEY_JSON ARTIFACT_DIRECTORY [AGGREGATE_R_X AGGREGATE_R_Y]");
}
if ((await stat(keyPath)).mode & 0o077) throw Error("Restrict the private key file to its owner before running this command.");
const key = JSON.parse(await readFile(keyPath, "utf8"));
const trustee = custody ? Number(args[2]) : key.trustee;
if (custody && (key.network !== "testnet" || key.custody !== "single-operator")) {
  throw Error("The combined custody file must belong to the Testnet single-operator mode.");
}
const scalar = custody ? key.trustees?.[trustee - 1] : key.scalar;
if (![1, 2].includes(trustee) || typeof scalar !== "string" || !/^[0-9]{1,76}$/.test(scalar)
  || BigInt(scalar) <= 0n || BigInt(scalar) >= 2n ** 250n) {
  throw Error("Expected a trustee number (1 or 2) and a decimal 250-bit nonzero scalar.");
}
const c = await createPrimitives();
const aggregate = x === undefined ? c.G : [BigInt("0x" + x), BigInt("0x" + y)];
if (aggregate.some(value => BigInt(value) >= 21888242871839275222246405745257275088548364400416034343698204186575808495617n)) {
  throw Error("Aggregate coordinates must be canonical field elements.");
}
const input = shareInput(c, scalar, aggregate);
const { proof, publicSignals } = await groth16.fullProve(input,
  join(artifacts, "share_js", "share.wasm"), join(artifacts, "share.zkey"), undefined, undefined, { singleThread: true });
const vk = JSON.parse(await readFile(join(artifacts, "share.snarkjs.json"), "utf8"));
if (!await groth16.verify(vk, publicSignals, proof)) throw Error("The trustee proof does not match the verification key.");
const output = { trustee, proof: packProof(proof) };
if (x === undefined) output.publicKey = { x: hex32(input.pkShareX), y: hex32(input.pkShareY) };
else output.partial = { x: hex32(input.partialX), y: hex32(input.partialY) };
console.log(JSON.stringify(output));
process.exit(0);
