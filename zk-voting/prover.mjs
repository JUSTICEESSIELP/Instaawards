// All points accepted or returned by this API are [x, y] in decimal field encoding.
import {buildBabyjub, buildPoseidon} from 'circomlibjs';

const weights = [1n, 64n, 4096n];
export const ballotFields = ['root','domain','project','nullifier','revision','pkX','pkY','rX','rY','cX','cY'];
export const shareFields = ['pkShareX','pkShareY','aggregateRX','aggregateRY','partialX','partialY'];

export function randomScalar() {
    const bytes = new Uint8Array(32);
    let n;
    do {
        globalThis.crypto.getRandomValues(bytes);
        bytes[0] &= 3;
        n = bytes.reduce((v,b) => (v << 8n) + BigInt(b), 0n);
    } while (!n);
    return n.toString();
}

export async function createPrimitives() {
    const [baby, poseidon] = await Promise.all([buildBabyjub(), buildPoseidon()]);
    const toPoint = p => p.map(v => baby.F.e(BigInt(v)));
    const fromPoint = p => p.map(v => baby.F.toObject(v).toString());
    return {
        G: fromPoint(baby.Base8),
        hash: values => poseidon.F.toObject(poseidon(values.map(BigInt))).toString(),
        add: (a,b) => fromPoint(baby.addPoint(toPoint(a),toPoint(b))),
        mul: (p,n) => fromPoint(baby.mulPointEscalar(toPoint(p),BigInt(n))),
        neg: p => fromPoint([baby.F.neg(toPoint(p)[0]),toPoint(p)[1]]),
    };
}

export function ballotInput(crypto, values) {
    const {secret, pathElements, pathIndices, choice, randomness, root, domain, project, revision, pkX, pkY} = values;
    const weight = weights[Number(choice)];
    if (!weight) throw Error('Unknown ballot choice');
    const [rX,rY] = crypto.mul(crypto.G,randomness);
    const [cX,cY] = crypto.add(crypto.mul([pkX,pkY],randomness),crypto.mul(crypto.G,weight));
    const nullifier = crypto.hash([secret,domain,project]);
    return {secret:String(secret),pathElements:pathElements.map(String),pathIndices:pathIndices.map(String),
        choice:String(choice),randomness:String(randomness),root:String(root),domain:String(domain),project:String(project),
        revision:String(revision),pkX:String(pkX),pkY:String(pkY),nullifier,rX,rY,cX,cY};
}

export function shareInput(crypto, scalar, aggregateR) {
    const [pkShareX,pkShareY] = crypto.mul(crypto.G,scalar);
    const [partialX,partialY] = crypto.mul(aggregateR,scalar);
    const [aggregateRX,aggregateRY] = aggregateR;
    return {scalar:String(scalar),pkShareX,pkShareY,aggregateRX,aggregateRY,partialX,partialY};
}

export function buildTree(crypto, leaves) {
    if (leaves.length > 256) throw Error('Roster exceeds circuit depth');
    const levels = [[...leaves.map(String),...Array(256-leaves.length).fill('0')]];
    for (let depth=0; depth<8; depth++) {
        const previous = levels[depth];
        levels.push(Array.from({length:previous.length/2},(_,i)=>crypto.hash(previous.slice(2*i,2*i+2))));
    }
    return {
        root: levels[8][0],
        path(index) {
            if (!Number.isInteger(index) || index < 0 || index >= leaves.length) throw Error('Unknown voter index');
            const pathElements = [], pathIndices = [];
            for (const level of levels.slice(0,8)) {
                pathElements.push(level[index^1]);
                pathIndices.push(index&1);
                index >>= 1;
            }
            return {pathElements,pathIndices};
        }
    };
}

export const hex32 = value => BigInt(value).toString(16).padStart(64,'0');
const g1 = p => hex32(p[0])+hex32(p[1]);
const g2 = p => [p[0][1],p[0][0],p[1][1],p[1][0]].map(hex32).join('');
export const packProof = p => g1(p.pi_a)+g2(p.pi_b)+g1(p.pi_c);
export const verifierParts = vk => ({alpha:g1(vk.vk_alpha_1),beta:g2(vk.vk_beta_2),gamma:g2(vk.vk_gamma_2),delta:g2(vk.vk_delta_2),ic:vk.IC.map(g1)});
export const packVerifier = v => v.alpha+v.beta+v.gamma+v.delta+v.ic.join('');

// Enumerate the bounded counts after trustees release the aggregate decryption shares.
export function decodeTally(crypto, plaintext, count) {
    if (!Number.isInteger(count) || count < 0 || count > 32) throw Error('Ballot count outside pilot limit');
    // With all ballots initially assigned to Support, moving one to Needs more review
    // adds (64−1)G, and moving one to Recuse adds (4096−1)G.
    const toReview = crypto.mul(crypto.G,63);
    const toRecuse = crypto.mul(crypto.G,4095);
    let recusePoint = crypto.mul(crypto.G,count);
    for(let recuse=0; recuse<=count; recuse++) {
        let point = recusePoint;
        for(let review=0; review<=count-recuse; review++) {
            if (point[0] === plaintext[0] && point[1] === plaintext[1]) return [count-review-recuse, review, recuse];
            point = crypto.add(point,toReview);
        }
        recusePoint = crypto.add(recusePoint,toRecuse);
    }
    throw Error('Decrypted aggregate does not encode counts for this ballot');
}
