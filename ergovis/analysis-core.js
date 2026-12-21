/**
 * ErgoVis — geometry and sampled-video summaries.
 *
 * All angles are two-dimensional projections in the image plane. They are not
 * calibrated anatomical 3D measurements. The thresholds below are adjustable
 * observation settings, not a RULA/REBA score or a regulatory risk threshold.
 */

export const DEFAULT_CONFIG = Object.freeze({
  side: 'right',
  visibility: 0.65,
  trunkThreshold: 20,
  armThreshold: 45,
  minEventDuration: 1,
  sampleHz: 3,
});

const EPSILON = 1e-8;
const JOINTS = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24 },
};

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const clamp = (value, lower, upper) => Math.max(lower, Math.min(upper, value));

function resolvedConfig(config) {
  const source = config && typeof config === 'object' ? config : {};
  const numberOrDefault = (name, min, max = Infinity) => (
    isFiniteNumber(source[name]) && source[name] >= min && source[name] <= max
      ? source[name]
      : DEFAULT_CONFIG[name]
  );
  return {
    side: source.side === 'left' ? 'left' : 'right',
    visibility: numberOrDefault('visibility', 0, 1),
    trunkThreshold: numberOrDefault('trunkThreshold', 0, 180),
    armThreshold: numberOrDefault('armThreshold', 0, 180),
    minEventDuration: numberOrDefault('minEventDuration', 0),
    sampleHz: isFiniteNumber(source.sampleHz) && source.sampleHz > 0
      ? source.sampleHz : DEFAULT_CONFIG.sampleHz,
  };
}

function imagePoint(landmark, width, height, visibility) {
  if (!landmark || !isFiniteNumber(landmark.x) || !isFiniteNumber(landmark.y)) return null;
  if (landmark.x < 0 || landmark.x > 1 || landmark.y < 0 || landmark.y > 1) return null;
  if (!isFiniteNumber(landmark.visibility) || landmark.visibility < visibility) return null;
  // Some MediaPipe JS versions omit presence. When supplied, it must also pass.
  if (landmark.presence !== undefined && landmark.presence !== null
      && (!isFiniteNumber(landmark.presence) || landmark.presence < visibility)) return null;
  return { x: landmark.x * width, y: landmark.y * height };
}

function vector(from, to) {
  return { x: to.x - from.x, y: to.y - from.y };
}

function angleBetween(first, second) {
  const firstLength = Math.hypot(first.x, first.y);
  const secondLength = Math.hypot(second.x, second.y);
  if (firstLength < EPSILON || secondLength < EPSILON) return null;
  const cosine = clamp(
    (first.x * second.x + first.y * second.y) / (firstLength * secondLength), -1, 1,
  );
  const degrees = Math.acos(cosine) * 180 / Math.PI;
  return isFiniteNumber(degrees) ? degrees : null;
}

/**
 * Measure visible joints on the selected side.
 *
 * trunk: hip-to-shoulder angle relative to image-up.
 * arm: shoulder-to-elbow angle relative to shoulder-to-hip.
 * elbow: internal shoulder/elbow/wrist angle.
 *
 * Each measurement can be available independently. `valid` means both primary
 * indicators (trunk and arm) are available; an unavailable elbow does not erase
 * those indicators. Visibility is a model output, not a measurement guarantee.
 */
export function measurePose(landmarks, width, height, config = DEFAULT_CONFIG) {
  const options = resolvedConfig(config);
  const unavailable = { trunk: null, arm: null, elbow: null, valid: false, side: options.side };
  if (!Array.isArray(landmarks) || !isFiniteNumber(width) || !isFiniteNumber(height)
      || width <= 0 || height <= 0) return unavailable;

  const indices = JOINTS[options.side];
  const point = (name) => imagePoint(landmarks[indices[name]], width, height, options.visibility);
  const shoulder = point('shoulder');
  const hip = point('hip');
  const elbowPoint = point('elbow');
  const wrist = point('wrist');

  // Convert normalized x/y to pixels first: normalized axes have different scale
  // on non-square video frames and would otherwise produce incorrect angles.
  const trunk = shoulder && hip
    ? angleBetween(vector(hip, shoulder), { x: 0, y: -1 }) : null;
  const arm = shoulder && hip && elbowPoint
    ? angleBetween(vector(shoulder, elbowPoint), vector(shoulder, hip)) : null;
  const elbow = shoulder && elbowPoint && wrist
    ? angleBetween(vector(elbowPoint, shoulder), vector(elbowPoint, wrist)) : null;

  return { trunk, arm, elbow, valid: trunk !== null && arm !== null, side: options.side };
}

function validAngle(value) {
  return isFiniteNumber(value) && value >= 0 && value <= 180 ? value : null;
}

function metricAccumulator(withExposure) {
  return {
    validSeconds: 0,
    ...(withExposure ? { exposedSeconds: 0 } : {}),
    max: null,
    weightedSum: 0,
  };
}

function metricResult(accumulator, withExposure) {
  return {
    validSeconds: accumulator.validSeconds,
    ...(withExposure ? {
      exposedSeconds: accumulator.exposedSeconds,
      exposedPercent: accumulator.validSeconds > 0
        ? clamp(100 * accumulator.exposedSeconds / accumulator.validSeconds, 0, 100)
        : null,
    } : {}),
    max: accumulator.max,
    mean: accumulator.validSeconds > 0 ? accumulator.weightedSum / accumulator.validSeconds : null,
  };
}

/**
 * Summarize sampled observations without filling missing intervals.
 *
 * A sample describes the interval up to the next sample or clip end, limited to
 * 1.5 / sampleHz seconds. This is a sampled-duration estimate, not a claim that
 * every video frame was measured. Longer gaps remain unassessed.
 *
 * Exposure percentages use each indicator's own valid time as denominator.
 * Coverage requires trunk AND arm. Short exposed intervals still count in
 * exposure totals; minEventDuration only filters the event list.
 */
export function summarizeSamples(samples, duration, config = DEFAULT_CONFIG) {
  const options = resolvedConfig(config);
  const clipDuration = isFiniteNumber(duration) && duration > 0 ? duration : 0;
  const intervalCap = 1.5 / options.sampleHz;
  const byTime = new Map();

  // Last observation at a duplicate timestamp wins, allowing reviewed values.
  for (const sample of Array.isArray(samples) ? samples : []) {
    if (!sample || !isFiniteNumber(sample.t) || sample.t < 0 || sample.t >= clipDuration) continue;
    byTime.set(sample.t, sample);
  }
  const ordered = [...byTime.values()].sort((first, second) => first.t - second.t);
  const accumulators = {
    trunk: metricAccumulator(true),
    arm: metricAccumulator(true),
    elbow: metricAccumulator(false),
  };
  const thresholds = { trunk: options.trunkThreshold, arm: options.armThreshold };
  const active = { trunk: null, arm: null };
  const events = [];
  let coverageSeconds = 0;

  const flush = (metric) => {
    const event = active[metric];
    if (event && event.duration + EPSILON >= options.minEventDuration) {
      events.push({
        id: `${metric}-${Math.round(event.start * 1000)}-${Math.round(event.end * 1000)}`,
        metric,
        start: event.start,
        end: event.end,
        duration: event.duration,
        max: event.max,
        mean: event.weightedSum / event.duration,
      });
    }
    active[metric] = null;
  };

  for (let index = 0; index < ordered.length; index += 1) {
    const sample = ordered[index];
    const end = Math.min(clipDuration, ordered[index + 1]?.t ?? clipDuration, sample.t + intervalCap);
    const interval = Math.max(0, end - sample.t);
    if (interval <= 0) continue;
    const values = {
      trunk: validAngle(sample.metrics?.trunk),
      arm: validAngle(sample.metrics?.arm),
      elbow: validAngle(sample.metrics?.elbow),
    };

    if (values.trunk !== null && values.arm !== null) coverageSeconds += interval;

    for (const metric of ['trunk', 'arm', 'elbow']) {
      const value = values[metric];
      const accumulator = accumulators[metric];
      if (value !== null) {
        accumulator.validSeconds += interval;
        accumulator.weightedSum += value * interval;
        accumulator.max = accumulator.max === null ? value : Math.max(accumulator.max, value);
      }
      if (metric === 'elbow') continue;

      const exceeds = value !== null && value >= thresholds[metric];
      if (!exceeds) {
        flush(metric);
        continue;
      }
      accumulator.exposedSeconds += interval;

      if (active[metric] && Math.abs(active[metric].end - sample.t) > EPSILON) flush(metric);
      if (!active[metric]) {
        active[metric] = {
          start: sample.t, end, duration: interval, max: value, weightedSum: value * interval,
        };
      } else {
        active[metric].end = end;
        active[metric].duration += interval;
        active[metric].max = Math.max(active[metric].max, value);
        active[metric].weightedSum += value * interval;
      }
    }
  }
  flush('trunk');
  flush('arm');
  events.sort((first, second) => first.start - second.start || first.metric.localeCompare(second.metric));
  coverageSeconds = clamp(coverageSeconds, 0, clipDuration);

  return {
    duration: clipDuration,
    sampleCount: ordered.length,
    coverageSeconds,
    coveragePercent: clipDuration > 0 ? 100 * coverageSeconds / clipDuration : 0,
    metrics: {
      trunk: metricResult(accumulators.trunk, true),
      arm: metricResult(accumulators.arm, true),
      elbow: metricResult(accumulators.elbow, false),
    },
    events,
    unknownSeconds: Math.max(0, clipDuration - coverageSeconds),
  };
}

/** Format a nonnegative clip time as mm:ss, or hh:mm:ss for longer recordings. */
export function formatTime(seconds) {
  const total = isFiniteNumber(seconds) ? Math.floor(Math.max(0, seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  const pad = (value) => String(value).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(remaining)}` : `${pad(minutes)}:${pad(remaining)}`;
}

function smoothWindow(time, start, end, ramp = 0.6) {
  const smooth = (value) => {
    const bounded = clamp(value, 0, 1);
    return bounded * bounded * (3 - 2 * bounded);
  };
  return smooth((time - start) / ramp) * smooth((end - time) / ramp);
}

/**
 * Synthetic demonstration only. These are generated joint coordinates, not
 * measurements of a person, a model benchmark, or a validated workplace study.
 * The 12–14 s interval deliberately has insufficient landmark visibility.
 */
export function makeDemoSamples() {
  const width = 960;
  const height = 540;
  const duration = 24;
  const samples = [];
  const radians = (degrees) => degrees * Math.PI / 180;

  for (let frame = 0; frame < duration * DEFAULT_CONFIG.sampleHz; frame += 1) {
    const t = frame / DEFAULT_CONFIG.sampleHz;
    const trunkAngle = 6 + Math.sin(t * 0.7) * 1.5
      + 32 * smoothWindow(t, 4, 9) + 24 * smoothWindow(t, 16, 19);
    const armAngle = 14 + Math.sin(t * 1.2) * 2
      + 75 * smoothWindow(t, 7, 11) + 65 * smoothWindow(t, 18, 22);
    const elbowAngle = 105 + 8 * Math.sin(t * 0.5);
    const torsoRadians = radians(trunkAngle);
    const upperArmRadians = radians(90 + trunkAngle - armAngle);
    const forearmRadians = upperArmRadians - radians(180 - elbowAngle);
    const hip = { x: 440, y: 322 };
    const shoulder = {
      x: hip.x + Math.sin(torsoRadians) * 150,
      y: hip.y - Math.cos(torsoRadians) * 150,
    };
    const elbow = {
      x: shoulder.x + Math.cos(upperArmRadians) * 82,
      y: shoulder.y + Math.sin(upperArmRadians) * 82,
    };
    const wrist = {
      x: elbow.x + Math.cos(forearmRadians) * 78,
      y: elbow.y + Math.sin(forearmRadians) * 78,
    };
    const head = {
      x: shoulder.x + Math.sin(torsoRadians) * 35,
      y: shoulder.y - Math.cos(torsoRadians) * 35,
    };
    const pixels = Array.from({ length: 33 }, () => ({ ...hip }));
    const put = (index, x, y) => { pixels[index] = { x, y }; };

    // Head, profile facing right, with a slight offset for the far-side joints.
    put(0, head.x + 25, head.y - 4);
    put(1, head.x + 13, head.y - 11);
    put(2, head.x + 15, head.y - 11);
    put(3, head.x + 17, head.y - 10);
    put(4, head.x + 17, head.y - 11);
    put(5, head.x + 19, head.y - 11);
    put(6, head.x + 21, head.y - 10);
    put(7, head.x - 5, head.y - 2);
    put(8, head.x - 1, head.y - 2);
    put(9, head.x + 18, head.y + 8);
    put(10, head.x + 22, head.y + 8);
    put(11, shoulder.x - 12, shoulder.y + 3);
    put(12, shoulder.x, shoulder.y);
    put(13, elbow.x - 12, elbow.y + 3);
    put(14, elbow.x, elbow.y);
    put(15, wrist.x - 12, wrist.y + 3);
    put(16, wrist.x, wrist.y);
    for (const [index, distance, offset] of [[17, 19, -12], [18, 19, 0], [19, 25, -12], [20, 25, 0], [21, 10, -12], [22, 10, 0]]) {
      put(index, wrist.x + Math.cos(forearmRadians) * distance + offset,
        wrist.y + Math.sin(forearmRadians) * distance + (offset ? 3 : 0));
    }
    put(23, hip.x - 12, hip.y + 3);
    put(24, hip.x, hip.y);
    put(25, hip.x - 19, 411);
    put(26, hip.x + 3, 412);
    put(27, hip.x - 23, 493);
    put(28, hip.x + 5, 496);
    put(29, hip.x - 33, 500);
    put(30, hip.x - 5, 503);
    put(31, hip.x + 5, 503);
    put(32, hip.x + 33, 507);

    const visibility = t >= 12 && t < 14 ? 0.15 : 0.98;
    const landmarks = pixels.map((point) => ({
      x: point.x / width,
      y: point.y / height,
      z: 0,
      visibility,
      presence: visibility,
    }));
    samples.push({ t, landmarks, metrics: measurePose(landmarks, width, height, DEFAULT_CONFIG) });
  }

  return { samples, duration, width, height, simulated: true };
}
