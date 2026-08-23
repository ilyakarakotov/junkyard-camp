import { describe, expect, it } from 'vitest'
import {
  FINAL_STAGE,
  clampStage,
  countUpDeci,
  isRevealed,
  meterFill,
  podium,
  revealStage,
} from './finale'
import { standings } from './derive'
import { DAYS, TEAMS } from './seed'
import type { CategoryId, ScoreEvent, TeamId } from './types'

let n = 0
const ev = (teamId: TeamId, dayId: string, categoryId: CategoryId, deltaDeci: number): ScoreEvent => ({
  id: `f${++n}`,
  occurredAt: '2026-08-23T09:00:00.000Z',
  dayId,
  teamId,
  categoryId,
  deltaDeci,
  note: null,
  actorId: 'test',
  deviceId: 'test',
  reversesEventId: null,
  syncedAt: null,
})

describe('podium', () => {
  it('shows three teams and no more', () => {
    const events = TEAMS.map((t, i) => ev(t.id, 'day1', 'cleanliness', 10 - i))
    const rows = standings(events, DAYS, TEAMS)
    expect(podium(rows)).toHaveLength(3)
  })

  it('keeps the standings order, tie-break included', () => {
    // warriors and gems tie on 1.0; standings sorts stably, so roster order
    // (warriors before gems) decides — and the finale must not re-sort.
    const events = [
      ev('gems', 'day1', 'cleanliness', 10),
      ev('warriors', 'day1', 'cleanliness', 10),
      ev('pearls', 'day1', 'cleanliness', 10),
      ev('pearls', 'day1', 'golden_key', 10),
    ]
    const rows = standings(events, DAYS, TEAMS)
    expect(podium(rows).map((r) => r.teamId)).toEqual(['pearls', 'warriors', 'gems'])
    expect(podium(rows).map((r) => r.rank)).toEqual([1, 2, 2])
  })

  it('survives a camp with fewer than three scoring teams', () => {
    const rows = standings([ev('forged', 'day1', 'behavior', 10)], DAYS, TEAMS)
    expect(podium(rows)).toHaveLength(3) // eight teams always exist; all score 0
    expect(podium([])).toEqual([])
  })
})

describe('reveal staging', () => {
  it('reveals third, then second, then the champion', () => {
    expect(revealStage(3)).toBe(1)
    expect(revealStage(2)).toBe(2)
    expect(revealStage(1)).toBe(FINAL_STAGE)
  })

  it('leaves every column dark while armed', () => {
    expect([1, 2, 3].map((p) => isRevealed(p, 0))).toEqual([false, false, false])
    expect([1, 2, 3].map((p) => isRevealed(p, 1))).toEqual([false, false, true])
    expect([1, 2, 3].map((p) => isRevealed(p, 2))).toEqual([false, true, true])
    expect([1, 2, 3].map((p) => isRevealed(p, 3))).toEqual([true, true, true])
  })

  it('clamps an operator past either end of the staircase', () => {
    expect(clampStage(-4)).toBe(0)
    expect(clampStage(9)).toBe(FINAL_STAGE)
    expect(clampStage(Number.NaN)).toBe(0)
    expect(clampStage(2)).toBe(2)
  })
})

describe('meterFill', () => {
  it('fills the champion channel exactly', () => {
    expect(meterFill(159, 159, 18)).toEqual({ lit: 18, partial: false })
  })

  it('scales the others against the champion', () => {
    // 153/159 of 18 slots = 17.32 -> seventeen whole slots and a partial
    expect(meterFill(153, 159, 18)).toEqual({ lit: 17, partial: true })
    // exactly half fills nine slots with nothing left over
    expect(meterFill(80, 160, 18)).toEqual({ lit: 9, partial: false })
  })

  it('never overflows its channel', () => {
    expect(meterFill(400, 100, 18).lit).toBe(18)
    expect(meterFill(400, 100, 18).partial).toBe(false)
  })

  it('leaves everything dark when nothing has been scored', () => {
    expect(meterFill(0, 0, 18)).toEqual({ lit: 0, partial: false })
    expect(meterFill(50, 0, 18)).toEqual({ lit: 0, partial: false })
    expect(meterFill(0, 120, 18)).toEqual({ lit: 0, partial: false })
  })
})

describe('countUpDeci', () => {
  it('starts at zero and lands exactly on the total', () => {
    expect(countUpDeci(159, 0, 900)).toBe(0)
    expect(countUpDeci(159, 900, 900)).toBe(159)
    expect(countUpDeci(159, 5000, 900)).toBe(159)
  })

  it('only ever holds whole tenths', () => {
    for (let t = 0; t <= 900; t += 17) {
      expect(Number.isInteger(countUpDeci(159, t, 900))).toBe(true)
    }
  })

  it('never counts backwards', () => {
    let last = -1
    for (let t = 0; t <= 900; t += 9) {
      const v = countUpDeci(237, t, 900)
      expect(v).toBeGreaterThanOrEqual(last)
      last = v
    }
  })

  it('is instant when the flight has no duration (reduced motion)', () => {
    expect(countUpDeci(159, 0, 0)).toBe(159)
  })
})
