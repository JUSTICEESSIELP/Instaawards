import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { zKey } from "snarkjs";

const phase1 = {
  url: "https://circom.info/powersOfTau28_hez_final_13.ptau",
  blake2b: "58efc8bf2834d04768a3d7ffcd8e1e23d461561729beaac4e3e7a47829a1c9066d5320241e124a1a8e8aa6c75be0ba66f65bc8239a0542ed38e11276f6fdb4d9",
};
const [ptauArgument, outArgument] = process.argv.slice(2);
if (!ptauArgument || !outArgument) throw Error("Usage: node seed-ceremony.mjs VERIFIED_PTAU OUTPUT_DIRECTORY");
const source = dirname(fileURLToPath(import.meta.url));
const ptau = resolve(ptauArgument);
const output = resolve(outArgument);
const digest = async (algorithm, path) => createHash(algorithm).update(await readFile(path)).digest("hex");

if (await digest("blake2b512", ptau) !== phase1.blake2b) {
  throw Error("Powers of Tau does not match the published digest.");
}
console.log("Powers of Tau matches the published BLAKE2b digest.");

const work = await mkdtemp(join(tmpdir(), "instawards-ceremony-"));
try {
  const circuits = [];
  for (const name of ["ballot", "share"]) {
    execFileSync(join(source, "node_modules/.bin/circom2"), [
      `circuits/${name}.circom`, "-l", "node_modules", "--O2", "--r1cs", "-o", work,
    ], { cwd: source, stdio: "inherit" });
    const circuit = `${name}.r1cs`;
    const starter = `${name}.initial.zkey`;
    const checkpoint = `${name}.coordinator.zkey`;
    await zKey.newZKey(join(work, circuit), ptau, join(work, starter));
    const contribution = await zKey.contribute(join(work, starter), join(work, checkpoint), "Instawards coordinator", randomBytes(64).toString("hex"));
    if (!await zKey.verifyFromR1cs(join(work, circuit), ptau, join(work, checkpoint))) throw Error(`${name} verification failed.`);
    circuits.push({ name, circuit, starter, checkpoint, contribution: Buffer.from(contribution).toString("hex"), sha256: {
      circuit: await digest("sha256", join(work, circuit)), starter: await digest("sha256", join(work, starter)),
      checkpoint: await digest("sha256", join(work, checkpoint)),
    } });
    console.log(`Verified ${name} coordinator contribution.`);
  }
  await mkdir(output, { recursive: true });
  for (const { circuit, starter, checkpoint } of circuits) {
    for (const name of [circuit, starter, checkpoint]) await copyFile(join(work, name), join(output, name));
  }
  const manifest = { preparedAt: new Date().toISOString(), phase1, circuits };
  await writeFile(join(output, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
} finally {
  await rm(work, { recursive: true, force: true });
}
process.exit(0);
