// Generates a local Powers of Tau transcript for synthetic test rounds only.
import {curves,powersOfTau} from 'snarkjs';
import {randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
if (!process.argv[2]) throw Error('Usage: node phase1-test.mjs NEW_OUTPUT_DIRECTORY');
const out=resolve(process.argv[2]);
await mkdir(out,{recursive:true});
const scratch=await mkdtemp(join(out,'phase1-'));
const curve=await curves.getCurveFromName('bn128');
try {
    const initial=join(scratch,'initial.ptau'), contributed=join(scratch,'contributed.ptau');
    await powersOfTau.newAccumulator(curve,13,initial);
    await powersOfTau.contribute(initial,contributed,'Synthetic local ceremony',randomBytes(64).toString('hex'));
    await powersOfTau.preparePhase2(contributed,join(out,'test.ptau'));
} finally {
    await curve.terminate();
    await rm(scratch,{recursive:true,force:true});
}
process.exit(0);
