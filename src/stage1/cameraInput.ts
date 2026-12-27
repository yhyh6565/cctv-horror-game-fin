import { CALIB_LOST_WARN, CALIB_TRY_S } from '../game/config'
import type { Gesture, ScissorsKind } from '../game/rules'
import type { Landmark } from '../spikes/hand/landmarks'

export const CALIBRATION_GESTURES = ['rock', 'paper', 'scissors'] as const
const CALIBRATION_WINDOW_MS = CALIB_LOST_WARN.windowS * 1000
const CALIBRATION_TRY_MS = CALIB_TRY_S * 1000
// 아래쪽으로 빠질 때 손목이 먼저 보이지 않으므로 손바닥 중심도 함께 본다.
const BOTTOM_WRIST = 0.92
const BOTTOM_PALM = 0.78

export const CONTACT_DEPTH = .96
const MIN_REACH_GAIN = .18

export class Calibration {
  restPalm = 0
  reachPalm = 0
  palm = 0

  get canCapture() {
    return this.palm > 0 && (!this.restPalm || this.palm >= this.restPalm * (1 + MIN_REACH_GAIN))
  }

  capture() {
    if (!this.canCapture || this.reachPalm) return
    if (!this.restPalm) this.restPalm = this.palm
    else this.reachPalm = this.palm
  }

  depth(palm: number) {
    return this.reachPalm ? Math.max(0, Math.min(1, (palm - this.restPalm) / (this.reachPalm - this.restPalm))) : 0
  }

  index = 0
  failures = 0
  warn = false
  scissors: ScissorsKind | null = null
  private samples: { t: number; present: boolean }[] = []
  private startedAt: number | null = null
  private tryAt: number | null = null

  sample(t: number, present: boolean, gesture: Gesture | null, scissors: ScissorsKind | null, palm = 0) {
    this.palm = gesture === 'paper' ? palm : 0
    if (this.scissors) return
    this.startedAt ??= t
    this.samples.push({ t, present })
    this.samples = this.samples.filter(s => s.t > t - CALIBRATION_WINDOW_MS)
    this.warn = t - this.startedAt >= CALIBRATION_WINDOW_MS
      && this.samples.filter(s => !s.present).length / this.samples.length > CALIB_LOST_WARN.ratio

    const expected = CALIBRATION_GESTURES[this.index]
    if (gesture === expected) {
      if (expected !== 'scissors') this.index++
      else if (scissors) this.scissors = scissors
    }
    if (CALIBRATION_GESTURES[this.index] !== 'scissors' || this.scissors) return
    this.tryAt ??= t
    if (t - this.tryAt >= CALIBRATION_TRY_MS) {
      this.failures++
      this.tryAt = t
    }
  }
}

export interface ScreenPoint { x: number; y: number }
export interface HitArea { center: ScreenPoint; radius: ScreenPoint }
export interface FloorTarget extends HitArea { floor: number }

export function cameraPoint(point: Landmark): ScreenPoint {
  return { x: 1 - point.x, y: point.y }
}

/** 층 버튼과 11번 열림 버튼은 손 모양 없이 같은 검지 끝 좌표를 사용한다. */
export function fingertipInside(point: ScreenPoint, area: HitArea, retained = false): boolean {
  const padding = retained ? 1.2 : 1
  return Math.abs(point.x - area.center.x) <= area.radius.x * padding
    && Math.abs(point.y - area.center.y) <= area.radius.y * padding
}

export function floorAt(point: ScreenPoint, floors: FloorTarget[], previous: number | null): number | null {
  const retained = floors.find(floor => floor.floor === previous)
  if (retained && fingertipInside(point, retained, true)) return previous
  return floors.find(floor => fingertipInside(point, floor))?.floor ?? null
}

export function handExit(points: Landmark[] | undefined): 'bottom' | 'other' {
  if (!points) return 'other'
  const palm = points[9]
  return points[0].y >= BOTTOM_WRIST && palm.y >= BOTTOM_PALM && palm.x > 0.12 && palm.x < 0.88
    ? 'bottom' : 'other'
}
