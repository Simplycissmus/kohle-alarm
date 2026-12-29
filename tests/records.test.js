import test from 'node:test';
import assert from 'node:assert/strict';
import { best, challenge, record } from '../kohle/records.js';

test('the arcade rewards a higher score and the duel a shorter time', () => {
  const data = new Map();
  globalThis.localStorage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
  assert.equal(best(false), 0);
  assert.ok(record(false, 834));
  assert.ok(record(true, 17383));
  assert.ok(!record(false, 833));
  assert.ok(!record(true, 17700));
  assert.ok(record(false, 984));
  assert.ok(record(true, 16200));
  assert.equal(best(false), 984);
  assert.equal(best(true), 16200);
  assert.equal(data.size, 2);
});

test('a lost duel and invalid values cannot set records', () => {
  for (const value of [undefined, null, -32, 0, 4.3, Infinity, '124', NaN]) {
    assert.equal(record(true, value), false);
  }
});

test('storage can be blocked', () => {
  globalThis.localStorage = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  assert.ok(record(false, 100001));
  assert.equal(best(false), 100001);
});

test('challenge links carry just one time and never change the local record', () => {
  const before = best(true);
  assert.equal(challenge('#beat=17383'), 17383);
  for (const hash of ['#beat=8', '#beat=0000', '#beat=45678a', '#beat=1000&x=1', '#beat=1234567']) {
    assert.equal(challenge(hash), null);
  }
  assert.equal(best(true), before);
});
