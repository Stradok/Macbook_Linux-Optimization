// Run: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_WEIGHT, addSample, MIN_SAMPLES, formatHours, historyWatts, learnedWatts} from '../extensions/battery-card@local/estimate.js';

test('averages only recent discharging samples with a believable draw', () => {
    const history = [
        '100\t50.000\tdischarging', // too old
        '200\t8.000\tdischarging',
        '210\t0.000\tdischarging',  // zero reading
        '220\t30.000\tcharging',    // not on battery
        '230\t12.000\tdischarging',
        '240\t500.000\tdischarging', // glitch
        '',
    ].join('\n');
    assert.equal(historyWatts(history, 150), 10);
});

test('returns null when the history has no usable sample', () => {
    assert.equal(historyWatts('', 0), null);
});

test('keeps a separate running mean per mode without mutating the input', () => {
    const empty = {};
    const one = addSample(empty, 'balanced', 10);
    const two = addSample(one, 'balanced', 20);
    assert.deepEqual(empty, {});
    assert.deepEqual(two, {balanced: {mean: 15, count: 2}});
    assert.equal(addSample(two, 'balanced', 0), two);
});

test('caps the sample weight so recent use still moves the mean', () => {
    const old = {balanced: {mean: 10, count: MAX_WEIGHT}};
    const next = addSample(old, 'balanced', 10 + MAX_WEIGHT / 100);
    assert.equal(next.balanced.count, MAX_WEIGHT);
    assert.ok(Math.abs(next.balanced.mean - 10.01) < 1e-9);
});

test('formats watt-hours over watts as hours and minutes', () => {
    assert.equal(formatHours(33, 10), '3h 18m');
    assert.equal(formatHours(10.1, 10), '1h 01m');
});

test('trusts a mode only after enough samples', () => {
    assert.equal(learnedWatts({}, 'balanced'), null);
    assert.equal(learnedWatts({balanced: {mean: 9, count: MIN_SAMPLES - 1}}, 'balanced'), null);
    assert.equal(learnedWatts({balanced: {mean: 9, count: MIN_SAMPLES}}, 'balanced'), 9);
});
