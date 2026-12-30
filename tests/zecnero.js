"use strict";
const assert = require('assert');
const u = require('../index.js');
const vectors = require('./zecnero.json');

const clone = (obj) => JSON.parse(JSON.stringify(obj));

function mine(template, nonce, extraNonce) {
  const blob = Buffer.from(template.blocktemplate_blob, 'hex');
  assert.strictEqual(blob.slice(108, 112).toString('hex'), '00000000');
  extraNonce.copy(blob, template.reserved_offset);
  return u.constructNewZecneroBlob(blob, nonce);
}

for (const b of vectors.blocks) {
  const raw = Buffer.from(b.raw, 'hex');
  let offset = 142;
  const txs = b.tx_sizes.map((size, i) => ({ hash: b.txids[i], data: raw.slice(offset, offset += size).toString('hex') }));
  const template = u.ZecneroBlockTemplate({
    algo: 'rx/zecnero2', version: 4, height: b.height, bits: b.bits, target: b.target, seedhash: b.seedhash,
    previousblockhash: b.previousblockhash, blockcommitmentshash: b.blockcommitmentshash,
    defaultroots: { merkleroot: b.merkleroot }, coinbasetxn: txs[0], transactions: txs.slice(1),
    curtime: b.time, mintime: b.time - 1, maxtime: b.time + 1,
  });
  const block = mine(template, raw.slice(108, 112), raw.slice(112, 140));
  assert.strictEqual(block.toString('hex'), b.raw, `block ${  b.height}`);
  assert.strictEqual(u.zecneroBlockHash(block).toString('hex'), b.id);
  assert.strictEqual(u.convertZecneroBlob(block).toString('hex'), b.raw.slice(0, 280));
  assert.strictEqual(template.seed_hash, b.seedhash);
  assert.strictEqual(template.difficulty, Number((2n ** 256n - 1n) / BigInt(`0x${  b.target}`)));
}

const EXTRA_NONCE = Buffer.from(Array.from({ length: 28 }, (_, i) => i + 1));
const bridge = vectors.bridge_template;
const block = mine(u.ZecneroBlockTemplate(bridge), Buffer.from('01000000', 'hex'), EXTRA_NONCE);
assert.strictEqual(u.convertZecneroBlob(block).toString('hex'),
  '04000000' +
  '8afe60aa3c8071410bc2cd95a03799e495692079ee58988f3702c42731ae744e' +
  'd4961721fbf699205ae4838c2ced23d64f3b0a83e8144d4bce881c8d03d97f97' +
  'd8ac5ea7014a1e0f0fe39e3ec57d0711e043e4b0eccc874d79a9809d4b875c03' +
  '4bd2496b0000101e010000000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c');
assert.strictEqual(u.zecneroBlockHash(block).toString('hex'),
  Buffer.from('71228e68833eea0f11a987a2af7ab84c701ac35b6ec2d66f3192dc98187260c0', 'hex').reverse().toString('hex'));

const node = u.ZecneroBlockTemplate(vectors.node_template);
assert.strictEqual(node.height, 2931867);
assert.strictEqual(node.seed_hash, vectors.node_template.seedhash);
assert.strictEqual(node.reserved_offset, 112);

const time = (curtime) => Buffer.from(u.ZecneroBlockTemplate({ ...bridge, curtime }).blocktemplate_blob, 'hex').readUInt32LE(100);
assert.strictEqual(time(bridge.mintime - 1), bridge.mintime);
assert.strictEqual(time(bridge.maxtime + 1), bridge.maxtime);

const bad = {
  'unsupported algo':       t => { t.algo = 'rx/zecnero'; },
  'algo undefined':         t => { delete t.algo; },
  'merkle root mismatch':   t => { t.transactions.reverse(); },
  'bad hash':               t => { t.previousblockhash = t.previousblockhash.slice(2); },
  'bad bits':               t => { t.bits = '1e10'; },
  'zero target':            t => { t.target = '0'.repeat(64); },
  'mintime is after':       t => { t.mintime = t.maxtime + 1; },
  'bad data of tx':         t => { t.transactions[0].data += 'zz'; },
};
for (const message in bad) {
  const template = clone(bridge);
  bad[message](template);
  assert.throws(() => u.ZecneroBlockTemplate(template), new RegExp(message));
}

console.log('PASSED');
