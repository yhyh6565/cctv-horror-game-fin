import { describe, expect, it } from 'vitest'
import { Debouncer, HandStore } from '../spikes/hand/handInput'
import { curlFor, poseRightHand, project } from '../spikes/hand/fakeHand'
import { Calibration, cameraPoint, floorAt, handExit } from './cameraInput'

describe('04A 카메라 입력', () => {
  it('이전 장치·중단의 안정화를 이어 쓰지 않고 새 세대에서 300ms를 확인한다', () => {
    const debounce = new Debouncer()
    expect(debounce.push('rock', null, 0)).toBe(false)
    expect(debounce.push('rock', null, 299)).toBe(false)
    expect(debounce.push('rock', null, 300)).toBe(true)
    debounce.reset()
    expect(debounce.push('rock', null, 10000)).toBe(false)
    expect(debounce.push('rock', null, 10299)).toBe(false)
    expect(debounce.push('rock', null, 10300)).toBe(true)
  })

  it('가위 유형이 바뀌면 후보는 가위지만 새로 안정되기 전에는 제출할 수 없다', () => {
    const store = new HandStore()
    const push = (kind: 'thumb-index' | 'index-middle', t: number) => {
      const landmarks = project(poseRightHand(curlFor('scissors', kind)), [.5, .68], 1.3, 4 / 3)
      store.push({ landmarks, handedness: 'right', t }, () => {})
    }
    push('thumb-index', 0)
    push('thumb-index', 300)
    expect(store.confirmed).toBe('scissors')
    expect(store.committedScissors).toBe('thumb-index')
    push('index-middle', 310)
    expect(store.raw).toBe('scissors')
    expect(store.confirmed).toBe('none')
    push('index-middle', 609)
    expect(store.confirmed).toBe('none')
    push('index-middle', 610)
    expect(store.confirmed).toBe('scissors')
    expect(store.committedScissors).toBe('index-middle')
  })

  it('세 수를 순서대로 확인하고 반복해서 확정된 가위 종류를 보존한다', () => {
    const calibration = new Calibration()
    calibration.sample(0, true, 'paper', null)
    expect(calibration.index).toBe(0)
    calibration.sample(300, true, 'rock', null)
    calibration.sample(600, true, 'paper', null)
    calibration.sample(4600, true, null, null)
    calibration.sample(8600, true, null, null)
    expect(calibration.failures).toBe(2)
    calibration.sample(9000, true, 'scissors', 'thumb-index')
    calibration.sample(9400, true, 'scissors', 'index-middle')
    expect(calibration.scissors).toBe('thumb-index')
  })

  it('같은 사람의 평소 손바닥과 18% 이상 큰 손바닥으로 접촉 거리를 보정한다', () => {
    const calibration = new Calibration()
    calibration.palm = 0.1
    calibration.capture()
    calibration.palm = 0.11
    calibration.capture()
    expect(calibration.reachPalm).toBe(0)
    calibration.palm = 0.15
    calibration.capture()
    expect(calibration.depth(0.099)).toBe(0)
    expect(calibration.depth(0.125)).toBeCloseTo(0.5)
    expect(calibration.depth(0.16)).toBe(1)
  })

  it('최근 1초 표본에서 손 소실 비율이 20%를 넘을 때만 위치 도움을 표시한다', () => {
    const calibration = new Calibration()
    for (const t of [0, 200, 400, 600, 800, 1000]) calibration.sample(t, t !== 400, null, null)
    expect(calibration.warn).toBe(false)
    calibration.sample(1200, false, null, null)
    expect(calibration.warn).toBe(true)
  })

  it.each([['bottom', .5, .92, .78], ['other', .12, .92, .78], ['other', .88, .92, .78],
    ['other', .5, .919, .78], ['other', .5, .92, .779]] as const)(
    '손목과 손바닥의 마지막 같은 영상으로 %s 이탈을 구분한다', (exit, x, wrist, palm) => {
      const points = Array.from({ length: 21 }, (_, i) => ({ x, y: i === 0 ? wrist : palm, z: 0 }))
      expect(handExit(points)).toBe(exit)
      expect(handExit(undefined)).toBe('other')
      expect(cameraPoint(points[8]).x).toBe(1 - x)
    },
  )

  it('층의 체류 영역은 기존 층에만 여유를 주고 새 층에는 진입을 다시 요구한다', () => {
    const area = { center: { x: .25, y: .5 }, radius: { x: .1, y: .1 } }
    const floors = [{ ...area, floor: 1 }, { ...area, center: { x: .75, y: .5 }, floor: 2 }]
    const outside = { x: .36, y: .5 }
    expect(floorAt(outside, floors, null)).toBeNull()
    expect(floorAt(outside, floors, 1)).toBe(1)
    expect(floorAt({ x: .75, y: .5 }, floors, 1)).toBe(2)
  })
})
