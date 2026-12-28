import { describe, expect, it } from 'vitest'
import { contactOpacity, pigmentReleaseAt, updateContactTimes } from './contactPigment'

describe('duel contact pigment', () => {
  it.each([5200, 4700])('keeps the pressed print through an early result for a %i ms grip', grip => {
    const contactAt = 350, escapeAt = contactAt + grip
    const glass = { contactAt: null, escapeAt: null }
    updateContactTimes(glass, { contactAt, escapeAt }, false)
    updateContactTimes(glass, null, true)
    expect(glass).toEqual({ contactAt, escapeAt })
    const peak = contactOpacity(contactAt + 600, contactAt, escapeAt, 1, 0)
    expect(peak).toBe(.79)
    expect(contactOpacity(escapeAt - 1, contactAt, escapeAt, 1, peak)).toBe(peak)
    expect(contactOpacity(escapeAt, contactAt, escapeAt, 1, peak)).toBeCloseTo(peak * .44)
    expect(contactOpacity(escapeAt + 330, contactAt, escapeAt, 0, peak)).toBeCloseTo(peak * .22)
    expect(contactOpacity(escapeAt + 660, contactAt, escapeAt, 0, peak)).toBe(0)
    updateContactTimes(glass, null, false)
    expect(glass).toEqual({ contactAt: null, escapeAt: null })
  })

  it('uses the earlier visible detachment on victory and keeps the original release during a later room change', () => {
    expect(pigmentReleaseAt(5200, 4200)).toBe(4200)
    expect(pigmentReleaseAt(5200, 5500)).toBe(5200)
    expect(pigmentReleaseAt(5200, null)).toBe(5200)
  })
})
