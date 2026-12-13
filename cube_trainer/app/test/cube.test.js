import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { isValidState, normalizeMac } from '../src/cube.js';

// The library's ESM build does not load in plain Node (its aes-js import), the CJS one does.
const { toKociembaFacelets } = createRequire(import.meta.url)('gan-web-bluetooth');

const solved = {
    CP: [0, 1, 2, 3, 4, 5, 6, 7],
    CO: Array(8).fill(0),
    EP: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    EO: Array(12).fill(0),
};
const facelets = toKociembaFacelets(solved.CP, solved.CO, solved.EP, solved.EO);

test('normalizeMac accepts common notations', () => {
    assert.equal(normalizeMac('ab-12-cd-34-ef-56'), 'AB:12:CD:34:EF:56');
    assert.equal(normalizeMac(' AB12CD34EF56 '), 'AB:12:CD:34:EF:56');
});

test('normalizeMac rejects anything else', () => {
    for (const bad of ['', null, 'AB:12:CD', 'GAN12uiFp-77F']) assert.equal(normalizeMac(bad), null);
});

test('isValidState accepts a solved cube', () => {
    assert.equal(isValidState(facelets, solved), true);
});

test('isValidState rejects a broken permutation', () => {
    assert.equal(isValidState(facelets, { ...solved, CP: [0, 0, 2, 3, 4, 5, 6, 7] }), false);
    assert.equal(isValidState(facelets, { ...solved, EP: [...solved.EP.slice(0, 11), 15] }), false);
});
