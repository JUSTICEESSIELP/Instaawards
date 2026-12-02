use crate::Point;
use soroban_sdk::{
    crypto::bn254::{Bn254Fr as Fr, Bn254G1Affine as G1, Bn254G2Affine as G2},
    vec, Bytes, BytesN, Env, Vec, U256,
};

const MODULUS: [u8; 32] = [
    48, 100, 78, 114, 225, 49, 160, 41, 184, 80, 69, 182, 129, 129, 88, 93, 40, 51, 232, 72, 121,
    185, 112, 145, 67, 225, 245, 147, 240, 0, 0, 1,
];
const BASE_X: [u8; 32] = [
    11, 183, 122, 106, 214, 62, 115, 155, 78, 172, 178, 224, 157, 98, 119, 193, 42, 184, 216, 1, 5,
    52, 224, 182, 40, 147, 243, 246, 187, 149, 112, 81,
];
const BASE_Y: [u8; 32] = [
    37, 121, 114, 3, 247, 160, 178, 73, 37, 87, 46, 28, 209, 107, 249, 237, 252, 224, 5, 31, 185,
    225, 51, 119, 75, 60, 37, 122, 135, 45, 125, 139,
];

pub fn canonical(value: &BytesN<32>) {
    assert!(value.to_array() < MODULUS, "noncanonical field");
}
fn small(e: &Env, n: u32) -> Fr {
    Fr::from_u256(U256::from_u32(e, n))
}
pub fn scalar(e: &Env, n: u32) -> BytesN<32> {
    small(e, n).to_bytes()
}
pub fn base(e: &Env) -> Point {
    Point {
        x: BytesN::from_array(e, &BASE_X),
        y: BytesN::from_array(e, &BASE_Y),
    }
}
pub fn identity(e: &Env) -> Point {
    Point {
        x: scalar(e, 0),
        y: scalar(e, 1),
    }
}

pub fn add(e: &Env, p: &Point, q: &Point) -> Point {
    let px = Fr::from_bytes(p.x.clone());
    let py = Fr::from_bytes(p.y.clone());
    let qx = Fr::from_bytes(q.x.clone());
    let qy = Fr::from_bytes(q.y.clone());
    let xx = px.clone() * qx.clone();
    let yy = py.clone() * qy.clone();
    let dxy = small(e, 168696) * xx.clone() * yy.clone();
    let x = (px * qy + py * qx) * (small(e, 1) + dxy.clone()).inv();
    let y = (yy - small(e, 168700) * xx) * (small(e, 1) - dxy).inv();
    Point {
        x: x.to_bytes(),
        y: y.to_bytes(),
    }
}
pub fn neg(e: &Env, p: &Point) -> Point {
    Point {
        x: (small(e, 0) - Fr::from_bytes(p.x.clone())).to_bytes(),
        y: p.y.clone(),
    }
}
pub fn weighted(e: &Env, mut n: u32) -> Point {
    let mut out = identity(e);
    let mut power = base(e);
    while n > 0 {
        if n & 1 == 1 {
            out = add(e, &out, &power);
        }
        n >>= 1;
        if n > 0 {
            power = add(e, &power, &power);
        }
    }
    out
}

fn point_bytes<const N: usize>(buf: &Bytes, offset: u32) -> BytesN<N> {
    let bytes: BytesN<N> = buf.slice(offset..offset + N as u32).try_into().unwrap();
    assert!(bytes.to_array() != [0u8; N], "infinity");
    bytes
}
fn g1(buf: &Bytes, i: u32) -> G1 {
    G1::from_bytes(point_bytes(buf, i))
}
fn g2(buf: &Bytes, i: u32) -> G2 {
    G2::from_bytes(point_bytes(buf, i))
}
pub fn check_vk(key: &Bytes, n: u32) {
    assert!(key.len() == 448 + 64 * (n + 1), "wrong verifier length");
    // Check every fixed point for a degenerate identity before configuration is frozen.
    g1(key, 0);
    g2(key, 64);
    g2(key, 192);
    g2(key, 320);
    for i in 0..=n {
        g1(key, 448 + i * 64);
    }
}
pub fn verify(e: &Env, key: &Bytes, inputs: &[BytesN<32>], proof: &Bytes) {
    assert!(proof.len() == 256, "wrong proof length");
    let host = e.crypto().bn254();
    let mut points = Vec::new(e);
    let mut scalars = Vec::new(e);
    for (i, input) in inputs.iter().enumerate() {
        canonical(input);
        points.push_back(g1(key, 512 + 64 * i as u32));
        scalars.push_back(Fr::from_bytes(input.clone()));
    }
    let linear = host.g1_add(&g1(key, 448), &host.g1_msm(points, scalars));
    let left = vec![e, -g1(proof, 0), g1(key, 0), linear, g1(proof, 192)];
    let right = vec![e, g2(proof, 64), g2(key, 64), g2(key, 192), g2(key, 320)];
    assert!(host.pairing_check(left, right), "invalid Groth16 proof");
}
