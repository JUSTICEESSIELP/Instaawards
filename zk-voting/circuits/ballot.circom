pragma circom 2.1.6;
include "common.circom";
include "circomlib/circuits/poseidon.circom";

template Ballot(){
    signal input root;
    signal input domain;
    signal input project;
    signal input nullifier;
    signal input revision;
    signal input pkX;
    signal input pkY;
    signal input rX;
    signal input rY;
    signal input cX;
    signal input cY;
    signal input secret;
    signal input pathElements[8];
    signal input pathIndices[8];
    signal input choice;
    signal input randomness;
    component rev = Num2Bits(32);
    rev.in <== revision;
    component leaf = Poseidon(1);
    leaf.inputs[0] <== secret;
    component scoped = Poseidon(3);
    scoped.inputs[0] <== secret;
    scoped.inputs[1] <== domain;
    scoped.inputs[2] <== project;
    nullifier === scoped.out;
    signal nodes[9];
    nodes[0] <== leaf.out;
    signal swaps[8];
    component hashes[8];
    for(var i=0;i<8;i++){
        pathIndices[i]*(pathIndices[i]-1) === 0;
        swaps[i] <== pathIndices[i]*(pathElements[i]-nodes[i]);
        hashes[i] = Poseidon(2);
        hashes[i].inputs[0] <== nodes[i]+swaps[i];
        hashes[i].inputs[1] <== pathElements[i]-swaps[i];
        nodes[i+1] <== hashes[i].out;
    }
    nodes[8] === root;
    component proof = Dleq();
    proof.scalar <== randomness;
    proof.point[0] <== pkX;
    proof.point[1] <== pkY;
    rX === proof.pub[0];
    rY === proof.pub[1];

    // Choose exactly one fixed-base plaintext point with weights 1, 64, 4096.
    component flags[3];
    var G[2] = [5299619240641551281634865583518297030282874472190772894086521144482721001553,16950150798460657717958625567821834550301663161624707787222815936182638968203];
    component msg = EscalarMulFix(13,G);
    for(var k=0;k<3;k++){
        flags[k] = IsEqual();
        flags[k].in[0] <== choice;
        flags[k].in[1] <== k;
    }
    flags[0].out + flags[1].out + flags[2].out === 1;
    for(var j=0;j<13;j++){
        if(j%6==0) msg.e[j] <== flags[j\6].out;
        else msg.e[j] <== 0;
    }
    component sum = BabyAdd();
    sum.x1 <== proof.shared[0];
    sum.y1 <== proof.shared[1];
    sum.x2 <== msg.out[0];
    sum.y2 <== msg.out[1];
    cX === sum.xout;
    cY === sum.yout;
}
component main {public [root,domain,project,nullifier,revision,pkX,pkY,rX,rY,cX,cY]} = Ballot();
