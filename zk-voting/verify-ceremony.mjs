import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { zKey } from "snarkjs";
import { packVerifier, verifierParts } from "./prover.mjs";

const [ptauPath, contributedDir, outputDir] = process.argv.slice(2);
if (!ptauPath || !contributedDir || !outputDir) {
  throw Error("Usage: node verify-ceremony.mjs VERIFIED_PTAU CONTRIBUTED_ZKEY_DIRECTORY NEW_OUTPUT_DIRECTORY");
}

const source = dirname(fileURLToPath(import.meta.url));
const checkpointDir = resolve(source, "../dist/zk-ceremony");
const { circuits, phase1 } = JSON.parse(await readFile(join(checkpointDir, "manifest.json"), "utf8"));
const ptau = resolve(ptauPath);
const output = resolve(outputDir);
const digest = async (path, algorithm = "sha256") => createHash(algorithm).update(await readFile(path)).digest("hex");
const expectedPhase1 = "58efc8bf2834d04768a3d7ffcd8e1e23d461561729beaac4e3e7a47829a1c9066d5320241e124a1a8e8aa6c75be0ba66f65bc8239a0542ed38e11276f6fdb4d9";
if (await digest(ptau, "blake2b512") !== expectedPhase1 || phase1.blake2b !== expectedPhase1) {
  throw Error("Powers of Tau does not match the published digest.");
}

async function verifyTranscript(circuit, zkey) {
  const contributions = [];
  let current;
  const logger = {
    debug() {},
    error: message => console.error(message),
    info(message) {
      // snarkjs 0.7.6 reports a verified contribution as a header followed by four lines of hash words.
      const number = /^contribution #(\d+)\b/.exec(message)?.[1];
      if (number) {
        const hash = message.split("\n").slice(-4).join("").replace(/\s/g, "");
        if (!/^[a-f0-9]{128}$/.test(hash)) throw Error("Unexpected snarkjs contribution output.");
        current = { number: Number(number), hash, beacon: false };
        contributions.push(current);
      } else if (message.startsWith("Beacon generator: ") && current) {
        current.beacon = true;
      }
    },
  };
  if (!await zKey.verifyFromR1cs(join(checkpointDir, circuit.circuit), ptau, zkey, logger)) {
    throw Error(circuit.name + " failed snarkjs verification.");
  }
  const ordered = contributions.reverse();
  if (ordered[0]?.number !== 1 || ordered[0].hash !== circuit.contribution || ordered[0].beacon) {
    throw Error(circuit.name + " does not extend the published coordinator checkpoint.");
  }
  if (!ordered.slice(1).some(contribution => !contribution.beacon)) {
    throw Error(circuit.name + " needs an additional private contribution after the coordinator.");
  }
  return ordered;
}

await mkdir(dirname(output), { recursive: true });
const work = await mkdtemp(join(dirname(output), ".ceremony-"));
try {
  const results = [];
  for (const name of ["ballot", "share"]) {
    const circuit = circuits.find(candidate => candidate.name === name);
    if (!circuit || await digest(join(checkpointDir, circuit.circuit)) !== circuit.sha256.circuit
      || await digest(join(checkpointDir, circuit.checkpoint)) !== circuit.sha256.checkpoint) {
      throw Error(name + " published ceremony inputs failed checksum validation.");
    }
    const zkey = join(work, name + ".zkey");
    await copyFile(resolve(contributedDir, name + ".contributed.zkey"), zkey);
    const contributions = await verifyTranscript(circuit, zkey);
    execFileSync(join(source, "node_modules/.bin/circom2"), [
      "circuits/" + name + ".circom", "-l", "node_modules", "--O2", "--r1cs", "--wasm", "-o", work,
    ], { cwd: source, stdio: "inherit" });
    if (await digest(join(work, name + ".r1cs")) !== circuit.sha256.circuit) {
      throw Error(name + " compiled circuit does not match the ceremony.");
    }
    const verificationKey = await zKey.exportVerificationKey(zkey);
    const verifier = join(work, name + ".vk.hex");
    await writeFile(verifier, packVerifier(verifierParts(verificationKey)) + "\n");
    await writeFile(join(work, name + ".snarkjs.json"), JSON.stringify(verificationKey) + "\n");
    const wasm = join(work, name + "_js", name + ".wasm");
    results.push({ name, contributions, sha256: {
      circuit: circuit.sha256.circuit, wasm: await digest(wasm), zkey: await digest(zkey), verifier: await digest(verifier),
    } });
    console.log("Verified " + name + " transcript and exported matching files.");
  }
  await writeFile(join(work, "manifest.json"), JSON.stringify({ phase1, circuits: results }, null, 2) + "\n");
  await mkdir(output);
  await rename(work, output);
  console.log("Wrote verified ceremony artifacts to " + basename(output) + ".");
} finally {
  await rm(work, { recursive: true, force: true });
}
process.exit(0);
