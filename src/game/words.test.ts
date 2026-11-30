import { afterEach, describe, expect, it, vi } from 'vitest'
import { dayLabel, todayKey } from './words'

describe('todayKey', () => {
  afterEach(() => vi.useRealTimers())

  // Italy is UTC+1 in late November, New York UTC-5: 00:00 ET is 05:00 UTC.
  it('is the NYT print day, so it changes at 06:00 in Italy', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T02:00:00+01:00')) // 02:00 Rome
    expect(todayKey()).toBe('2026-11-29')
    vi.setSystemTime(new Date('2026-11-30T04:59:00Z'))
    expect(todayKey()).toBe('2026-11-29')
    vi.setSystemTime(new Date('2026-11-30T05:00:00Z'))
    expect(todayKey()).toBe('2026-11-30')
  })

  it('formats the label as day/month', () => {
    expect(dayLabel('2026-11-30')).toBe('30/11')
  })
})
