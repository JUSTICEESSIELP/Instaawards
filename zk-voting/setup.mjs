import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {zKey} from 'snarkjs';
import {verifierParts, packVerifier} from './prover.mjs';
const source = dirname(fileURLToPath(import.meta.url));
const [outArg,ptauArg] = process.argv.slice(2);
if (!outArg || !ptauArg) throw Error('Usage: node setup.mjs OUTPUT_DIRECTORY PHASE2_PREPARED_PTAU');
const out = resolve(outArg), ptau = resolve(ptauArg);
await mkdir(out,{recursive:true});
for(const name of ['ballot','share']){
    const base = join(out,name);
    execFileSync(join(source,'node_modules/.bin/circom2'),['circuits/'+name+'.circom','-l','node_modules','--O2','--r1cs','--wasm','-o',out],{cwd:source,stdio:'inherit'});
    await zKey.newZKey(base+'.r1cs',ptau,base+'.initial.zkey');
    await zKey.contribute(base+'.initial.zkey',base+'.zkey','Instawards test-only contribution',randomBytes(64).toString('hex'));
    await unlink(base+'.initial.zkey');
    const vk = await zKey.exportVerificationKey(base+'.zkey');
    const parts = verifierParts(vk);
    await writeFile(base+'.snarkjs.json',JSON.stringify(vk));
    await writeFile(base+'.vk.json',JSON.stringify(parts));
    await writeFile(base+'.vk.hex',packVerifier(parts));
}
process.exit(0);
