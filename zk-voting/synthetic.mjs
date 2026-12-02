import {readFile,writeFile,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {groth16,wtns} from 'snarkjs';
import {ballotFields,shareFields,createPrimitives,ballotInput,shareInput,buildTree,packProof,randomScalar,decodeTally} from './prover.mjs';

const out = resolve(process.argv[2] || 'build');
const domain = BigInt(process.argv[3] || 20261201).toString();
const project = BigInt(process.argv[4] || 1).toString();
const c = await createPrimitives();
const seedPath = process.argv[5];
let seeds = {secrets:Array.from({length:5},randomScalar),trustees:Array.from({length:2},randomScalar)};
if (seedPath) {
    try {
        await writeFile(seedPath,JSON.stringify(seeds),{flag:'wx',mode:0o600});
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if ((await stat(seedPath)).mode & 0o077) throw Error('Synthetic seed file must have mode 0600');
        seeds=JSON.parse(await readFile(seedPath,'utf8'));
    }
}
const {secrets,trustees} = seeds;
const publicKeys = trustees.map(s=>c.mul(c.G,s));
const pk = c.add(...publicKeys);
const fields = {ballot:ballotFields,share:shareFields};
const keys = Object.fromEntries(await Promise.all(Object.keys(fields).map(async name=>[name,JSON.parse(await readFile(join(out,name+'.snarkjs.json')))])));
async function prove(name,input){
    const {publicSignals,proof} = await groth16.fullProve(input,join(out,name+'_js',name+'.wasm'),join(out,name+'.zkey'),undefined,undefined,{singleThread:true});
    assert.deepEqual(publicSignals,fields[name].map(f=>input[f]));
    assert(await groth16.verify(keys[name],publicSignals,proof));
    return {publicSignals,proof:packProof(proof),snarkjsProof:proof};
}

const tree = buildTree(c,secrets.map(s=>c.hash([s])));
if (seedPath) {
    await writeFile(join(out,'synthetic-keys.json'),JSON.stringify({publicKeys,pk,root:tree.root}));
}
const possessions = [];
for(const s of trustees) possessions.push(await prove('share',shareInput(c,s,c.G)));
const ballots = [];
const active = new Map();
// The first voter revises Support to Recuse.
for(const [i,choice,revision] of [[0,0,1],[1,1,1],[2,2,1],[3,0,1],[4,1,1],[0,2,2]]){
    const input = ballotInput(c,{secret:secrets[i],...tree.path(i),choice,randomness:randomScalar(),root:tree.root,domain,project,revision,pkX:pk[0],pkY:pk[1]});
    const result = await prove('ballot',input);
    ballots.push(result);
    active.set(input.nullifier,input);
}
assert.equal(active.size,5);
const original = active.values().next().value;
const witnessWasm = join(out,'ballot_js','ballot.wasm');
for (const invalid of [
    {...original, choice:'3'},
    {...original, randomness:'0'},
    {...original, secret:randomScalar()},
    {...original, pathIndices:[2,...original.pathIndices.slice(1)]},
]) {
    await assert.rejects(wtns.calculate(invalid,witnessWasm,{type:'mem'}));
}
const changedRevision = [...ballots[0].publicSignals];
changedRevision[4]='2';
assert.equal(await groth16.verify(keys.ballot,changedRevision,ballots[0].snarkjsProof),false);
const sum = points => points.reduce(c.add,['0','1']);
const latest = Array.from(active.values());
const aggregateR = sum(latest.map(v=>[v.rX,v.rY]));
const aggregateC = sum(latest.map(v=>[v.cX,v.cY]));
const shares = [];
const sharePoints = [];
for(const s of trustees){
    const input=shareInput(c,s,aggregateR);
    shares.push(await prove('share',input));
    sharePoints.push([input.partialX,input.partialY]);
}
const plaintext = c.add(aggregateC,c.neg(sum(sharePoints)));
const tally = decodeTally(c,plaintext,latest.length);
assert.deepEqual(tally,[1,2,2]);
assert.deepEqual(plaintext,c.mul(c.G,1n + 2n*64n + 2n*4096n));
const fixture = {domain,project,root:tree.root,pk,publicKeys,possessions,ballots,aggregateR,aggregateC,shares,plaintext,tally};
await writeFile(join(out,'synthetic.json'),JSON.stringify(fixture,null,2)+'\n');
console.log('Verified five voters, six ballots, two key possessions, two decryption shares, tampered revision rejection, and aggregate [1,2,2].');
process.exit(0);
