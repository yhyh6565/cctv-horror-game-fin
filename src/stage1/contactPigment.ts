import { MathUtils } from 'three'
import type { ContactGlass } from '../spikes/hand/palmContact'

export interface DuelContactGlass extends ContactGlass {
  contactAt: number | null
  escapeAt: number | null
}

type Times = Pick<DuelContactGlass, 'contactAt' | 'escapeAt'>

// Result publication removes the engine duel. Keep its contact until the hand lets go.
export function updateContactTimes(times: Times, duel: { contactAt: number | null; escapeAt: number | null } | null,
  result: boolean) {
  if (!result) {
    times.contactAt = duel?.contactAt ?? null
    times.escapeAt = duel?.escapeAt ?? null
  }
}

export function pigmentReleaseAt(escapeAt: number, detachedAt: number | null) {
  return detachedAt === null ? escapeAt : Math.min(escapeAt, detachedAt)
}

const PIGMENT = { seepMs: 580, fadeMs: 660, opacity: .79, residue: .44 }

export function contactOpacity(now: number, contactAt: number, releaseAt: number, pressure: number, peak: number) {
  if (now < releaseAt) return MathUtils.smoothstep(now - contactAt, 0, PIGMENT.seepMs) * pressure * PIGMENT.opacity
  return peak * PIGMENT.residue * (1 - MathUtils.smoothstep(now - releaseAt, 0, PIGMENT.fadeMs))
}
