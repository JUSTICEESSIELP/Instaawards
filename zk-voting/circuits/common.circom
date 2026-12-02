pragma circom 2.1.6;
include "circomlib/circuits/babyjub.circom";
include "circomlib/circuits/escalarmulany.circom";

// Establishes P = scalar*Base8 and Q = scalar*inputPoint.
// inputPoint belongs to the subgroup by the contract's admission rules.
template Dleq() {
    signal input scalar;
    signal input point[2];
    signal output pub[2];
    signal output shared[2];
    var G[2] = [5299619240641551281634865583518297030282874472190772894086521144482721001553,16950150798460657717958625567821834550301663161624707787222815936182638968203];
    component bits = Num2Bits(250);
    bits.in <== scalar;
    component zero = IsZero();
    zero.in <== scalar;
    zero.out === 0;
    component check = BabyCheck();
    check.x <== point[0];
    check.y <== point[1];
    component fixed = EscalarMulFix(250,G);
    component variable = EscalarMulAny(250);
    for(var j=0;j<2;j++) variable.p[j] <== point[j];
    for(var i=0;i<250;i++){
        fixed.e[i] <== bits.out[i];
        variable.e[i] <== bits.out[i];
    }
    for(var j=0;j<2;j++){
        pub[j] <== fixed.out[j];
        shared[j] <== variable.out[j];
    }
}
