/**
 * The finale's pure logic (§/finale — the closing ceremony screen).
 *
 * Everything the reveal needs that is not material: who is on the podium, how
 * far up its channel each meter is filled, which stage has revealed what, and
 * where a count-up sits mid-flight. No storage, no React, no floats reaching a
 * rendered score — the count-up carries whole tenths and `formatDeci` prints
 * them, exactly as every other number in the app does.
 */

import type { Standing } from './types'

/** Three columns. The other five teams do not appear on this screen at all. */
export const PODIUM_SIZE = 3

/** Stage 0 is armed; 1 reveals third, 2 second, 3 the champion. */
export const FINAL_STAGE = 3

/**
 * The teams the finale shows, best first.
 *
 * `standings()` has already sorted by total descending and is stable, so ties
 * keep roster order — the same order `/standings` prints. The finale must never
 * invent a tie-break of its own: the board and the ceremony disagreeing about
 * second place in front of the camp is the one failure this screen cannot have.
 */
export function podium(rows: Standing[]): Standing[] {
  return rows.slice(0, PODIUM_SIZE)
}

/** Podium place (1 = champion) to the stage that reveals it: 3rd first. */
export function revealStage(place: number): number {
  return PODIUM_SIZE + 1 - place
}

/** Whether the column in `place` has been revealed by `stage`. */
export function isRevealed(place: number, stage: number): boolean {
  return stage >= revealStage(place)
}

/** Clamp an operator's stage to the staircase that exists. */
export function clampStage(stage: number): number {
  if (!Number.isFinite(stage)) return 0
  return Math.max(0, Math.min(FINAL_STAGE, Math.floor(stage)))
}

export interface MeterFill {
  /** Whole slots lit, bottom-up. */
  lit: number
  /** A half-width slot above them for the remainder. */
  partial: boolean
}

/**
 * How far a column's meter fills, scaled against the champion so the champion
 * reads exactly full and the other two read as a fraction of it.
 *
 * Integer math end to end: `total * slots / champion` floored, never a float
 * ratio multiplied back out. A champion who has scored nothing (an empty camp,
 * or a screen opened before day one) leaves every meter dark rather than
 * dividing by zero.
 */
export function meterFill(totalDeci: number, championDeci: number, slots: number): MeterFill {
  if (championDeci <= 0 || totalDeci <= 0 || slots <= 0) return { lit: 0, partial: false }
  const scaled = Math.max(0, Math.round(totalDeci)) * Math.floor(slots)
  const champion = Math.round(championDeci)
  const lit = Math.min(Math.floor(slots), Math.floor(scaled / champion))
  return { lit, partial: lit < slots && scaled % champion !== 0 }
}

/**
 * Where a score count-up sits `t` ms into a `duration` ms flight, in whole
 * tenths. Eased out, so the numerals sprint and then settle rather than
 * ticking at a constant rate.
 *
 * The result is always an integer number of tenths: the readout never shows a
 * value the scoring model could not produce, not even for one frame.
 */
export function countUpDeci(targetDeci: number, t: number, duration: number): number {
  if (duration <= 0 || t >= duration) return targetDeci
  if (t <= 0) return 0
  const x = t / duration
  const eased = 1 - (1 - x) ** 3
  return Math.round(targetDeci * eased)
}
