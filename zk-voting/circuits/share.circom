pragma circom 2.1.6;
include "common.circom";

template Share(){
    signal input scalar;
    signal input pkShareX;
    signal input pkShareY;
    signal input aggregateRX;
    signal input aggregateRY;
    signal input partialX;
    signal input partialY;
    component proof = Dleq();
    proof.scalar <== scalar;
    proof.point[0] <== aggregateRX;
    proof.point[1] <== aggregateRY;
    pkShareX === proof.pub[0];
    pkShareY === proof.pub[1];
    partialX === proof.shared[0];
    partialY === proof.shared[1];
}
component main {public [pkShareX,pkShareY,aggregateRX,aggregateRY,partialX,partialY]} = Share();
