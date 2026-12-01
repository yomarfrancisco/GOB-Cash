import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  computeDeskOperatorSchedule,
  convertMznToZar,
  convertZarToMzn,
  deskPayCycleDay,
  roundSellRateDisplay,
} from './operatorDeskState'
import { sastToUtcMs } from '../routing/routingTime'

describe('operatorDeskState', () => {
  it('rounds sell rate to 2 dp', () => {
    assert.equal(roundSellRateDisplay(4.2367), 4.24)
  })

  it('converts both directions with cent rounding', () => {
    assert.equal(convertZarToMzn(95_000, 4.23), 401_850)
    assert.equal(convertMznToZar(401_850, 4.23), 95_000)
  })

  it('Tue before cut-off → Tue cycle; delivery Wed 09:00', () => {
    // 2026-03-03 is a Tuesday
    const now = sastToUtcMs(2026, 3, 3, 10, 0)
    const cycle = deskPayCycleDay(now)
    assert.deepEqual(cycle, { year: 2026, month: 3, day: 3 })
    const sched = computeDeskOperatorSchedule(now)
    assert.equal(sched.cutoffAtMs, sastToUtcMs(2026, 3, 3, 15, 0))
    assert.equal(sched.deliveryAtMs, sastToUtcMs(2026, 3, 4, 9, 0))
  })

  it('Tue after cut-off → Wed cycle; delivery Thu 09:00', () => {
    const now = sastToUtcMs(2026, 3, 3, 16, 0)
    const sched = computeDeskOperatorSchedule(now)
    assert.equal(sched.cutoffAtMs, sastToUtcMs(2026, 3, 4, 15, 0))
    assert.equal(sched.deliveryAtMs, sastToUtcMs(2026, 3, 5, 9, 0))
  })

  it('Sat after cut-off → Sun cycle day, cut-off Mon, delivery Tue 09:00', () => {
    // Sat 2026-03-07 16:00 → cycle Sun 8 → nextOperating cut-off Mon 9 15:00 → delivery Tue 10 09:00
    const now = sastToUtcMs(2026, 3, 7, 16, 0)
    const cycle = deskPayCycleDay(now)
    assert.deepEqual(cycle, { year: 2026, month: 3, day: 8 })
    const sched = computeDeskOperatorSchedule(now)
    assert.equal(sched.cutoffAtMs, sastToUtcMs(2026, 3, 9, 15, 0))
    assert.equal(sched.deliveryAtMs, sastToUtcMs(2026, 3, 10, 9, 0))
  })
})
