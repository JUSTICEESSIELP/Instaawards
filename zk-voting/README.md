# Encrypted Instawards advisory ballots

A chapter lead proves that their private credential belongs to the round roster and that their ciphertext contains one of the three allowed choices. The contract verifies a Groth16 proof on Stellar. A project-scoped nullifier lets the same lead replace their vote with a later revision. The advisory tally and the chapter's signed referral are separate records.

## Reproduce a synthetic round

Use Node 22+, npm, and a fresh output directory. Run the following commands from `zk-voting/`. Running setup again creates new verifier keys. An existing contract requires the keys, WebAssembly, and proving files from its original setup.

```sh
npm ci
node phase1-test.mjs build
node setup.mjs build build/test.ptau
npm test -- build
```

The synthetic round exercises five eligible voters and one replacement, verifies ten proofs, rejects a changed revision, and recovers final counts of one Support, two Needs more review, and two Recuse. The generated public fixture is `build/synthetic.json`. The circuit constraint counts at the pinned compiler version are 5,519 for ballots and 3,045 for shares.

To deploy a synthetic round whose domain incorporates its eventual contract address, use the optional private file to retain the synthetic credentials across runs. The first run creates the file with mode 0600. Use the public points from `build/synthetic-keys.json` in the constructor. After deployment, rerun using the contract-derived domain and the same private file.

```sh
node synthetic.mjs build 20261201 1 /tmp/instawards-synthetic-secrets.json
node synthetic.mjs build 0x<contract-domain-hex> 1 /tmp/instawards-synthetic-secrets.json
```

## Proof interface

Each field element uses canonical big-endian BN254 Fr encoding. Public inputs follow the order below. Decimal strings are used at the JavaScript boundary. Wire encoding for Soroban uses 32 bytes per field.

| Proof | Public inputs in order | Private inputs |
| --- | --- | --- |
| Ballot | root, domain, project, nullifier, revision, pkX, pkY, rX, rY, cX, cY | secret, eight pathElements, eight pathIndices, choice, randomness |
| Share | pkShareX, pkShareY, aggregateRX, aggregateRY, partialX, partialY | scalar |

The Merkle tree is 8 levels deep. Unallocated leaves are zero. The occupied leaf is Poseidon(secret). Internal nodes hash the ordered left/right children with Poseidon. The first path bit corresponds to the leaf level, with 1 for a right child. The nullifier is Poseidon(secret, domain, project). Public receipt data links successive revisions for the same project.

Encryption uses the Baby Jubjub Base8 generator. A uniformly sampled nonzero 250-bit scalar generates a fresh ciphertext per submission. The message equals 1G for Support, 64G for Needs more review and 4096G for Recuse. The contract limits each tally to 32 current ballots. Both trustees prove knowledge of their shares against Base8 before voting opens. Their combined key encrypts ballots. After close, each trustee proves its partial decryption against the aggregate R. The contract can check the published aggregate counts against the decrypted point.

The public browser API lives in `prover.mjs`. Generate credential secrets and fresh ballot randomness with `randomScalar()`, construct a witness with `ballotInput()`, and call `groth16.fullProve()` using the matching WebAssembly and proving key. The credential, path, choice, and randomness stay local. `packProof()` serializes uncompressed A, B and C with Ethereum BN254 G2 coordinate ordering. `setup.mjs` emits matching verifier bytes in `*.vk.hex`.

Each trustee keeps their `{"trustee":1,"scalar":"…"}` file on their own device with owner-only permissions. Run `node trustee-proof.mjs PRIVATE_KEY_JSON ARTIFACT_DIRECTORY` to export the public activation proof. For a closed ballot, the Head can copy the on-chain aggregate from the ballot dialog. Supply its `aggregateR.x` and `aggregateR.y` as the two additional arguments to export the public decryption proof. The Head submits the exported JSON from the ballot dialog.

For the single-operator Testnet pilot, use `node trustee-proof.mjs --custody CUSTODY_PRIVATE_JSON TRUSTEE_NUMBER ARTIFACT_DIRECTORY AGGREGATE_R_X AGGREGATE_R_Y` once per trustee number. The tool reads the local custody file and prints only a public proof. The Head pastes each public proof into the ballot dialog.

## Testnet assumptions

This local single-party setup is for synthetic rounds. Before real chapter votes, arrange an independently contributed and verified setup, check the verifier artifacts, and provision the two trustees independently. Both trustees are required for tally availability. Together they can decrypt individual archived ballots. A one-voter tally also reveals that voter's choice. Electorate privacy additionally depends on submission timing, the relayer, and keeping voter credentials private.

## Setup ceremony workspace

The Discord-authenticated **ZK setup** page gives the Head and active chapter leads the two compiled circuits, their checkpoint files, and a manifest with the file hashes and verified Phase 1 source. The initial coordinator round has a verified coordinator contribution for each circuit. **Start new ceremony** starts from the clean Phase 2 files and keeps earlier rounds in the workspace history. Contributions are made locally and handed off to the coordinator as `.zkey` files.

To prepare the files for a new deployment, run these commands from the repository root.

```sh
npm --prefix zk-voting ci
node zk-voting/seed-ceremony.mjs /path/to/powersOfTau28_hez_final_13.ptau dist/zk-ceremony
```

Use the published [Powers of Tau artifact](https://circom.info/powersOfTau28_hez_final_13.ptau). The script checks its published BLAKE2b digest, then independently verifies each Phase 2 coordinator checkpoint against its circuit and the Phase 1 file. Before using the resulting keys for votes, verify independent contributions against those same inputs, then export the final proving and verification artifacts together.

### Complete the coordinator round

An independent contributor uses a device they control, downloads both coordinator checkpoints and the manifest, and checks the checkpoint SHA-256 values against the manifest. In the directory containing the checkpoints, run:

```sh
npx snarkjs@0.7.6 zkey contribute ballot.coordinator.zkey ballot.contributed.zkey --name="Your name"
npx snarkjs@0.7.6 zkey contribute share.coordinator.zkey share.contributed.zkey --name="Your name"
```

Provide fresh private entropy when prompted for each circuit. Return the two contributed files and their SHA-256 values to the Head. The Head records who made the contributions through a trusted channel. Transcript verification checks the cryptography and continuity. The Head confirms contributor identity and independence.

From the workspace root, the Head or deployment operator verifies both files together and exports the matching Soroban verifiers, proving keys, and WebAssembly files to a new directory:

```sh
node zk-voting/verify-ceremony.mjs /path/to/powersOfTau28_hez_final_13.ptau /path/to/contributed-files zk-voting/build/verified-ceremony
```

Each trustee generates a fresh key on their own device with `node zk-voting/trustee-proof.mjs --new PRIVATE_KEY_JSON TRUSTEE_NUMBER`, using the assigned number `1` or `2`. The trustee keeps that private file on their device and sends the Head the public key and activation proof produced by `trustee-proof.mjs`. Use those public keys and the exported verifiers in the new contract deployment. Run a full rehearsal with sample applications before opening a real round.

The circuits use the pinned [circomlib Baby Jubjub and Poseidon implementations](https://github.com/iden3/circomlib), and setup and proving use [snarkjs](https://github.com/iden3/snarkjs).
