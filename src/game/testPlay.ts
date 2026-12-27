// 테스트용 진행 도우미: 시각을 들고 사건을 보내며 신호를 모은다. 앱 코드에서 쓰지 않는다.
import { createGame, step, type Effect, type GameEvent, type GameState } from './engine'
import { PANEL_WINDOW_S } from './config'
import type { Gesture } from './rules'
import type { SceneId } from './transitions'

type NoT<E> = E extends { t: number } ? Omit<E, 't'> : never
export type EventNoT = NoT<GameEvent>

export class Play {
  state: GameState = createGame()
  effects: Effect[] = []
  events: GameEvent[] = []

  get t(): number {
    return this.state.t
  }

  get scene(): SceneId {
    return this.state.scene
  }

  /** 지금 시각에 사건을 보낸다 */
  send(ev: EventNoT): this {
    return this.sendAt(this.t, ev)
  }

  sendAt(t: number, ev: EventNoT): this {
    return this.sendTogether(t, ev)
  }

  /** 같은 시각을 공유하는 입력·tick을 한 번에 확정한다. */
  sendTogether(t: number, ...events: EventNoT[]): this {
    const batch: GameEvent[] = events.map(ev => ({ ...ev, t }))
    this.events.push(...batch)
    const r = step(this.state, batch)
    this.state = r.state
    this.effects.push(...r.effects)
    return this
  }

  /** ms만큼 시간을 흘린다 */
  wait(ms: number): this {
    return this.sendAt(this.t + ms, { type: 'tick' })
  }

  show(gesture: Gesture | null): this {
    return this.send({ type: 'hand', present: true, gesture })
  }

  hide(exit: 'bottom' | 'other' = 'other'): this {
    return this.send({ type: 'hand', present: false, gesture: null, exit })
  }

  presented(): this {
    if (this.scene === 'no13' || this.scene === 'realization')
      return this.sendTogether(this.t, { type: 'presented' }, { type: 'round-call' })
    return this.send({ type: 'presented' })
  }

  readyQuestion(): this {
    return this.send({ type: 'question-ready' })
  }

  /** 경고 → 캘리브레이션 → 복도 → 탑승 */
  toBoarding(): this {
    return this.send({ type: 'warning-ack' }).send({ type: 'calibrated', scissors: 'index-middle' }).presented()
  }

  /** 탑승 → 층 버튼 창이 닫혀 혼자 움직임 → 1단계 */
  toStage1(): this {
    this.toBoarding().wait(PANEL_WINDOW_S * 1000).presented()
    if (this.scene !== 'stage1') throw new Error(`1단계에 못 감: ${this.scene}`)
    return this
  }

  round1(gesture: Gesture): this {
    return this.show(gesture).finishChoice()
  }

  catchAndWin(): this {
    if (!this.state.duel) this.send({ type: 'round-call' })
    this.send({ type: 'hand', present: true, gesture: 'paper', touching: true }).wait(300)
    return this.finishChoice('scissors')
  }

  /** 1단계 3판 무승 → 13번 → 2단계 */
  toStage2(): this {
    this.toStage1().round1('paper').round1('paper').round1('paper').presented()
    if (this.scene !== 'stage2') throw new Error(`2단계에 못 감: ${this.scene}`)
    return this
  }

  finishChoice(move = this.state.hand.candidate): this {
    if (!this.state.duel) this.send({ type: 'round-call' })
    this.show('rock').wait(3200).show(move).wait(400).show(move).wait(100)
    if (move === null) this.wait(2100).show(null).wait(500)
    return this
  }

  scenes(): SceneId[] {
    return this.effects.flatMap((e) => (e.type === 'scene' ? [e.to] : []))
  }
}
