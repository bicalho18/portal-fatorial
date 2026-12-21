import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG, measurePose, summarizeSamples, formatTime, makeDemoSamples,
} from '../ergovis/analysis-core.js';

const approximately = (actual, expected, tolerance = 1e-7) => {
  assert.ok(typeof actual === 'number', `Expected a number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) < tolerance, `Expected ${actual} ≈ ${expected}`);
};

function simplePose() {
  const landmarks = Array.from({ length: 33 }, () => null);
  const point = (x, y) => ({ x, y, visibility: 0.99, presence: 0.99 });
  // Pixel coordinates in a 1000×500 frame: shoulder(500,100), hip(500,300),
  // elbow(600,200), wrist(700,200). The upper arm is 45°, not the 26.6°
  // obtained by incorrectly treating normalized x and y as equal scales.
  landmarks[12] = point(0.5, 0.2);
  landmarks[24] = point(0.5, 0.6);
  landmarks[14] = point(0.6, 0.4);
  landmarks[16] = point(0.7, 0.4);
  return landmarks;
}

const sample = (t, trunk = 30, arm = 60, elbow = 100) => ({
  t, metrics: { trunk, arm, elbow },
});

test('image aspect ratio is respected for projected arm and elbow angles', () => {
  const result = measurePose(simplePose(), 1000, 500);
  approximately(result.trunk, 0);
  approximately(result.arm, 45);
  approximately(result.elbow, 135);
  assert.equal(result.valid, true);
  assert.equal(result.side, 'right');
});

test('trunk angle uses the hip-to-shoulder direction and image vertical', () => {
  const landmarks = simplePose();
  landmarks[12] = { x: 0.6, y: 0.2, visibility: 0.99 };
  landmarks[24] = { x: 0.4, y: 0.6, visibility: 0.99 };
  approximately(measurePose(landmarks, 1000, 500).trunk, 45);
});

test('a hidden elbow leaves trunk available without inventing other angles', () => {
  const landmarks = simplePose();
  landmarks[14].visibility = 0.3;
  const result = measurePose(landmarks, 1000, 500);
  approximately(result.trunk, 0);
  assert.equal(result.arm, null);
  assert.equal(result.elbow, null);
  assert.equal(result.valid, false);
});

test('a hidden hip leaves elbow available; supplied presence is checked', () => {
  const landmarks = simplePose();
  landmarks[24].presence = 0.2;
  const result = measurePose(landmarks, 1000, 500);
  assert.equal(result.trunk, null);
  assert.equal(result.arm, null);
  approximately(result.elbow, 135);
});

test('visibility is mandatory but optional MediaPipe presence may be absent', () => {
  const landmarks = simplePose();
  for (const landmark of landmarks) if (landmark) delete landmark.presence;
  assert.equal(measurePose(landmarks, 1000, 500).valid, true);
  delete landmarks[12].visibility;
  assert.equal(measurePose(landmarks, 1000, 500).trunk, null);
});

test('off-screen and coincident joints cannot be treated as measurable posture', () => {
  const offscreen = simplePose();
  offscreen[12].x = 1.2;
  assert.equal(measurePose(offscreen, 1000, 500).valid, false);
  const coincident = simplePose();
  coincident[24] = { ...coincident[12] };
  const result = measurePose(coincident, 1000, 500);
  assert.equal(result.trunk, null);
  assert.equal(result.arm, null);
  approximately(result.elbow, 135);
  assert.equal(measurePose(simplePose(), 0, 500).trunk, null);
});

test('left-side selection uses left-side joints without switching silently', () => {
  const landmarks = simplePose();
  assert.equal(measurePose(landmarks, 1000, 500, { side: 'left' }).valid, false);
  for (const [left, right] of [[11, 12], [13, 14], [15, 16], [23, 24]]) {
    landmarks[left] = { ...landmarks[right] };
  }
  const result = measurePose(landmarks, 1000, 500, { side: 'left' });
  approximately(result.arm, 45);
  assert.equal(result.side, 'left');
});

test('empty observations preserve unknown time and null measurements', () => {
  const result = summarizeSamples([], 10);
  assert.equal(result.duration, 10);
  assert.equal(result.sampleCount, 0);
  assert.equal(result.coverageSeconds, 0);
  assert.equal(result.unknownSeconds, 10);
  assert.equal(result.metrics.trunk.exposedPercent, null);
  assert.equal(result.metrics.trunk.max, null);
  assert.equal(result.metrics.trunk.mean, null);
  assert.deepEqual(result.events, []);
  assert.equal(summarizeSamples(null, undefined).coveragePercent, 0);
});

test('each exposure percentage uses its own valid time; coverage requires both', () => {
  const result = summarizeSamples([
    sample(0, 30, 60, null),
    sample(1 / 3, 10, null, null),
    sample(2 / 3, null, 20, null),
  ], 1, { minEventDuration: 0 });
  approximately(result.metrics.trunk.validSeconds, 2 / 3);
  approximately(result.metrics.trunk.exposedSeconds, 1 / 3);
  approximately(result.metrics.trunk.exposedPercent, 50);
  approximately(result.metrics.arm.validSeconds, 2 / 3);
  approximately(result.metrics.arm.exposedPercent, 50);
  approximately(result.coverageSeconds, 1 / 3);
  approximately(result.unknownSeconds, 2 / 3);
  assert.equal(result.metrics.elbow.mean, null);
});

test('null and nonnumeric values never turn into zero-degree observations', () => {
  const result = summarizeSamples([
    sample(0, null, 0, NaN),
    { t: 1 / 3, metrics: { trunk: undefined, arm: 0, elbow: '100' } },
    sample(2 / 3, '30', 0, Infinity),
  ], 1);
  assert.equal(result.metrics.trunk.validSeconds, 0);
  assert.equal(result.metrics.trunk.mean, null);
  assert.equal(result.metrics.trunk.max, null);
  assert.equal(result.metrics.trunk.exposedPercent, null);
  assert.equal(result.metrics.arm.mean, 0);
  assert.equal(result.metrics.arm.max, 0);
  assert.equal(result.metrics.arm.exposedPercent, 0);
  assert.equal(result.metrics.elbow.validSeconds, 0);
});

test('threshold equality is included and a clip-end event is retained', () => {
  const result = summarizeSamples([sample(0, 20, 44), sample(0.25, 20, 44)], 0.5, {
    sampleHz: 4, minEventDuration: 0.5,
  });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].metric, 'trunk');
  approximately(result.events[0].start, 0);
  approximately(result.events[0].end, 0.5);
  approximately(result.events[0].duration, 0.5);
  approximately(result.metrics.trunk.exposedPercent, 100);
});

test('missing-time gaps are capped and never joined into one event', () => {
  const result = summarizeSamples([
    sample(0), sample(1 / 3), sample(2), sample(7 / 3),
  ], 8 / 3, { minEventDuration: 0.6 });
  const trunkEvents = result.events.filter((event) => event.metric === 'trunk');
  assert.equal(trunkEvents.length, 2);
  approximately(trunkEvents[0].end, 5 / 6);
  approximately(trunkEvents[1].start, 2);
  approximately(result.coverageSeconds, 1.5);
  approximately(result.unknownSeconds, 7 / 6);
});

test('an occluded interval splits an event even when tracking later returns', () => {
  const result = summarizeSamples([
    sample(0), sample(1 / 3), sample(2 / 3, null, null), sample(1), sample(4 / 3),
  ], 5 / 3, { minEventDuration: 0.5 });
  const trunkEvents = result.events.filter((event) => event.metric === 'trunk');
  assert.equal(trunkEvents.length, 2);
  approximately(trunkEvents[0].end, 2 / 3);
  approximately(trunkEvents[1].start, 1);
  approximately(result.unknownSeconds, 1 / 3);
});

test('short-event filtering does not erase exposure from summary totals', () => {
  const result = summarizeSamples([sample(0, 30, 10), sample(1 / 3, 0, 10)], 2 / 3, {
    minEventDuration: 1,
  });
  assert.equal(result.events.length, 0);
  approximately(result.metrics.trunk.exposedSeconds, 1 / 3);
  approximately(result.metrics.trunk.exposedPercent, 50);
});

test('means are duration-weighted rather than an unweighted sample average', () => {
  const result = summarizeSamples([sample(0, 0, 0), sample(0.1, 100, 0)], 0.3);
  approximately(result.metrics.trunk.mean, 200 / 3);
});

test('unordered input, duplicate timestamps, and clip bounds are handled without mutation', () => {
  const input = [sample(0.5), sample(0, 0), sample(0, 50), sample(-1), sample(1), sample(NaN)];
  const originalTimes = input.map((entry) => entry.t);
  const result = summarizeSamples(input, 1, { sampleHz: 2, minEventDuration: 0 });
  assert.equal(result.sampleCount, 2);
  approximately(result.metrics.trunk.mean, 40);
  assert.deepEqual(input.map((entry) => entry.t), originalTimes);
});

test('the demonstration is explicitly synthetic and preserves the visibility gap', () => {
  const demo = makeDemoSamples();
  assert.equal(demo.simulated, true);
  assert.equal(demo.duration, 24);
  assert.equal(demo.samples.length, 72);
  assert.equal(demo.samples[0].landmarks.length, 33);
  const result = summarizeSamples(demo.samples, demo.duration, DEFAULT_CONFIG);
  approximately(result.coverageSeconds, 22);
  approximately(result.unknownSeconds, 2);
  assert.ok(result.events.some((event) => event.metric === 'trunk'));
  assert.ok(result.events.some((event) => event.metric === 'arm'));
  for (const event of result.events) {
    assert.ok(event.end <= 12 || event.start >= 14, 'No event may cross the synthetic occlusion');
  }
});

test('clip time formatting supports minutes, hours, and invalid input', () => {
  assert.equal(formatTime(65.9), '01:05');
  assert.equal(formatTime(3601), '01:00:01');
  assert.equal(formatTime(-10), '00:00');
  assert.equal(formatTime(null), '00:00');
});
