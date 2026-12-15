import {
  IndexSeriesPoint,
  LocalChannelObservation,
  LocalChannelPhase,
  LocalChannelResult,
  LocalChannelSide,
  LocalChannelWindow,
  RegressionChannelPoint,
} from '../types';
import {
  BAND_MULTIPLIER,
  calculateLogRegression,
  isoDateToDayNumber,
  normalizeIndexSeries,
} from './logRegression';

export function tryDateRange(
  daily: ReadonlyArray<IndexSeriesPoint>,
  start: string,
  end: string | null | undefined,
): { offset: number; count: number } | null {
  if (daily.length === 0 || start < daily[0].date || start > daily[daily.length - 1].date) {
    return null;
  }
  const stop = end || daily[daily.length - 1].date;
  if (stop < start || stop > daily[daily.length - 1].date) {
    return null;
  }

  const bound = (date: string, strict: boolean): number => {
    let low = 0;
    let high = daily.length;
    while (low < high) {
      const mid = low + Math.floor((high - low) / 2);
      if (daily[mid].date < date || (strict && daily[mid].date === date)) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    return low;
  };

  const offset = bound(start, false);
  const count = bound(stop, true) - offset;
  return count > 0 ? { offset, count } : null;
}

function indexOfDate(days: ReadonlyArray<IndexSeriesPoint>, date: string | null | undefined): number {
  if (!date) return -1;
  for (let i = 0; i < days.length; i++) {
    if (days[i].date === date) return i;
  }
  return -1;
}

function isPivot(points: ReadonlyArray<IndexSeriesPoint>, index: number, isHigh: boolean): boolean {
  const value = points[index].close;
  for (let j = index - 2; j <= index + 2; j++) {
    if (j === index) continue;
    if (isHigh ? value <= points[j].close : value >= points[j].close) return false;
  }
  return true;
}

class PrefixFit {
  private n = 0;
  private meanX = 0;
  private meanY = 0;
  private xx = 0;
  private xy = 0;
  private yy = 0;

  push(x: number, y: number): void {
    this.n++;
    const dx = x - this.meanX;
    const dy = y - this.meanY;
    this.meanX += dx / this.n;
    this.meanY += dy / this.n;
    this.xx += dx * (x - this.meanX);
    this.xy += dx * (y - this.meanY);
    this.yy += dy * (y - this.meanY);
  }

  tryBand(x: number, upperSide: boolean): { lower: number; upper: number } | null {
    if (this.n < 20 || this.xx <= 0 || (upperSide ? this.xy <= 0 : this.xy >= 0)) {
      return null;
    }
    const slope = this.xy / this.xx;
    const residual = this.yy - slope * this.xy;
    if (residual <= Math.max(1e-24 * this.n, this.yy * 1e-12)) {
      return null;
    }
    const middle = this.meanY + slope * (x - this.meanX);
    const width = BAND_MULTIPLIER * Math.sqrt(residual / this.n);
    return { lower: middle - width, upper: middle + width };
  }
}

function observeChannelPhases(
  samples: ReadonlyArray<IndexSeriesPoint>,
  side: LocalChannelSide,
): LocalChannelObservation {
  const empty = (phase: LocalChannelPhase = 'none'): LocalChannelObservation => ({
    phase,
    on: null,
    observedExtreme: null,
    reactionPivot: null,
    retest: null,
    side,
    trigger: null,
  });

  if (side === 'none' || samples.length < 21) return empty('none');

  const upperSide = side === 'upper';
  const watchPhase: LocalChannelPhase = upperSide ? 'upper-band-watch' : 'lower-band-watch';
  const turnPhase: LocalChannelPhase = upperSide ? 'weakening' : 'stabilizing';
  const extendsExtreme = (price: number, reference: number): boolean =>
    upperSide ? price > reference : price < reference;

  const origin = isoDateToDayNumber(samples[0].date);
  const prefix = new PrefixFit();
  let phase: LocalChannelPhase = 'none';
  let watchIndex = -1;
  let recoveryIndex = -1;
  let reaction: number | null = null;
  let retest: number | null = null;
  let retestConfirmed = -1;
  let extreme: IndexSeriesPoint | null = null;
  let trigger: IndexSeriesPoint | null = null;
  let invalidated: LocalChannelObservation | null = null;

  const snapshotCurrent = (
    stage: LocalChannelPhase,
    at: IndexSeriesPoint | null,
  ): LocalChannelObservation => ({
    phase: stage,
    on: at?.date ?? null,
    observedExtreme: extreme,
    reactionPivot: reaction !== null ? samples[reaction] : null,
    retest: retest !== null ? samples[retest] : null,
    side,
    trigger: at,
  });

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    const x = isoDateToDayNumber(sample.date) - origin;
    const y = Math.log(sample.close);
    const band = prefix.tryBand(x, upperSide);
    prefix.push(x, y);

    const nearBand =
      band !== null &&
      (upperSide
        ? y >= band.upper - (band.upper - band.lower) * 0.1
        : y <= band.lower + (band.upper - band.lower) * 0.1);
    const inside = band !== null && y >= band.lower && y <= band.upper;

    const boundary = phase === turnPhase && retest !== null ? samples[retest] : extreme;
    if (
      (phase === 'back-inside' || phase === turnPhase) &&
      boundary !== null &&
      extendsExtreme(sample.close, boundary.close)
    ) {
      const completedTurn = phase === turnPhase;
      if (completedTurn) {
        invalidated = snapshotCurrent('invalidated', sample);
      }
      phase = 'none';
      extreme = null;
      reaction = null;
      retest = null;
      trigger = null;
      if (completedTurn) continue;
    }

    if (phase === 'none') {
      if (nearBand) {
        watchIndex = i;
        extreme = sample;
        phase = watchPhase;
        trigger = sample;
        invalidated = null;
      }
      continue;
    }

    if (phase === watchPhase) {
      if (extreme && extendsExtreme(sample.close, extreme.close)) {
        extreme = sample;
      }
      if (i > watchIndex && inside && !nearBand) {
        recoveryIndex = i;
        phase = 'back-inside';
        trigger = sample;
      }
      continue;
    }

    if (phase !== 'back-inside') continue;

    if (retest !== null && extendsExtreme(sample.close, samples[retest].close)) {
      retest = null;
    }
    const pivot = i - 2;
    if (pivot >= Math.max(2, recoveryIndex) && reaction === null && isPivot(samples, pivot, !upperSide)) {
      reaction = pivot;
    }
    if (
      reaction !== null &&
      pivot > reaction &&
      isPivot(samples, pivot, upperSide) &&
      extreme &&
      !extendsExtreme(samples[pivot].close, extreme.close)
    ) {
      retest = pivot;
      retestConfirmed = i;
    }
    if (
      reaction !== null &&
      retest !== null &&
      i > retestConfirmed &&
      extendsExtreme(samples[reaction].close, sample.close)
    ) {
      phase = turnPhase;
      trigger = sample;
    }
  }

  return invalidated ?? snapshotCurrent(phase, trigger);
}

/**
 * Local trend channel regression calculator with two-sided causal stage observation.
 */
export function calculateLocalTrendChannel(
  points: ReadonlyArray<IndexSeriesPoint>,
  window: LocalChannelWindow,
  anchor?: string | null,
  end?: string | null,
): LocalChannelResult {
  const daily = normalizeIndexSeries(points.filter((p) => !p.isPartial)).points;

  let samples: IndexSeriesPoint[] = [];
  if (window === 'dateRange') {
    if (anchor) {
      const range = tryDateRange(daily, anchor, end);
      if (range) {
        samples = daily.slice(range.offset, range.offset + range.count);
      }
    }
  } else {
    let start = -1;
    if (window === 'sessions60') start = Math.max(0, daily.length - 60);
    else if (window === 'sessions120') start = Math.max(0, daily.length - 120);
    else start = indexOfDate(daily, anchor);
    if (start >= 0) {
      samples = daily.slice(start);
    }
  }

  const fit = calculateLogRegression(samples);
  const byDate: Record<string, RegressionChannelPoint> = {};
  for (const cp of fit.points) {
    byDate[cp.date] = cp;
  }

  const rounded =
    fit.isAvailable && fit.sigma > 0
      ? Math.round(fit.annualizedReturn * 100 * 100) / 100
      : 0;
  const side: LocalChannelSide = rounded > 0 ? 'upper' : rounded < 0 ? 'lower' : 'none';

  return {
    start: samples[0]?.date ?? '',
    end: samples[samples.length - 1]?.date ?? '',
    sampleCount: samples.length,
    fit,
    byDate,
    observation: observeChannelPhases(samples, side),
  };
}
