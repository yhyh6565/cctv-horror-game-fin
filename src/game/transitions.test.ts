import { describe, expect, it } from 'vitest'
import { ENDINGS, findTransition, isEnding, SCENES, transition, TRANSITIONS, type SceneId } from './transitions'

function reachable(from: SceneId): Set<SceneId> {
  const seen = new Set<SceneId>([from])
  const queue = [from]
  while (queue.length) {
    const cur = queue.shift()!
    for (const r of TRANSITIONS) {
      if (r.from === cur && !seen.has(r.to)) {
        seen.add(r.to)
        queue.push(r.to)
      }
    }
  }
  return seen
}

describe('§3·§4 장면 전환 표', () => {
  it('§4 같은 (장면, 트리거)에 줄이 둘 이상 없다', () => {
    const keys = TRANSITIONS.map((r) => `${r.from}|${r.on}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('§4 엔딩은 끝 상태: 엔딩에서 나가는 줄이 없다', () => {
    for (const r of TRANSITIONS) expect(isEnding(r.from), `${r.from} --${r.on}-->`).toBe(false)
  })

  it('§16 엔딩 6개가 모두 시작(경고 화면)에서 닿는다', () => {
    const all = reachable('warning')
    for (const e of ENDINGS) expect(all.has(e), e).toBe(true)
    expect(ENDINGS).toHaveLength(6)
  })

  it('§16 어떤 경로도 멈춰 있지 않다: 모든 장면이 시작에서 닿고, 엔딩이 아닌 장면은 엔딩에 닿는다', () => {
    const fromStart = reachable('warning')
    for (const sc of SCENES) {
      expect(fromStart.has(sc), `${sc} 시작에서 닿음`).toBe(true)
      if (isEnding(sc)) continue
      expect([...reachable(sc)].some(isEnding), `${sc} → 엔딩`).toBe(true)
    }
  })

  it('§3 원작 번호 순서: 1단계 승 → 3번 → 10번 → 귀가, 2단계 승 → 3번 → 11번 → 탈출', () => {
    expect(transition('stage1', 'stage1-win')).toBe('no3')
    expect(transition('no3', 'to-stairs')).toBe('no10')
    expect(transition('no10', 'presented')).toBe('end-home')
    expect(transition('stage2', 'stage2-win')).toBe('no3')
    expect(transition('no3', 'to-hold-button')).toBe('no11')
    expect(transition('no11', 'hold-complete')).toBe('end-escape')
  })

  it('§3 1단계 무승 → 13번 → 2단계, 세 번째 대답·11번 이탈 3회 → 99번 → 뒤바뀜', () => {
    expect(transition('stage1', 'stage1-no-win')).toBe('no13')
    expect(transition('no13', 'presented')).toBe('stage2')
    expect(transition('question', 'answer-third')).toBe('no99')
    expect(transition('no11', 'hold-fail-limit')).toBe('no99')
    expect(transition('no99', 'presented')).toBe('end-swapped')
  })

  it('§4.1 층 버튼은 탑승 장면에서만 전환을 만든다(혼자 움직이기 시작한 뒤에는 없다)', () => {
    const rows = TRANSITIONS.filter((r) => r.on === 'panel-pressed')
    expect(rows).toEqual([{ from: 'boarding', on: 'panel-pressed', to: 'panel-ride' }])
    expect(transition('panel-ride', 'presented')).toBe('end-absent')
  })

  it('§12.1 손 소실 점프스케어는 1·2단계 가위바위보에서만', () => {
    expect(TRANSITIONS.filter((r) => r.on === 'hand-lost-scare').map((r) => r.from)).toEqual(['stage1', 'stage2'])
  })

  it('§4 금지 전환: 표에 없는 전환은 예외', () => {
    expect(findTransition('stage1', 'stage2-win')).toBeNull()
    expect(() => transition('stage1', 'stage2-win')).toThrow(/전환 표에 없음/)
    expect(() => transition('ascend', 'panel-pressed')).toThrow()
    expect(() => transition('end-home', 'presented')).toThrow()
    expect(() => transition('no10', 'hold-complete')).toThrow()
  })
})
