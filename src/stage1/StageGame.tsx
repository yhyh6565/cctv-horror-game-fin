import { palmLength2D } from '../spikes/hand/landmarks'
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useGLTF, useTexture } from '@react-three/drei'
import { clearSpaceTextures } from '../components/space/surfaces'
import { GHOST_LOOK } from '../spikes/hand/config'
import { GHOST_URL } from '../spikes/hand/GhostHand'
import { GlassQuestion } from './GlassQuestion'
import { CalibrateView, RecoveryView, type CameraStatus } from './EntryScreen'
import { entryFailure, useEntryManual, type EntryFailure } from './entryManual'
import { HAND_LOST_SCARE_S, QUESTION_TIMEOUT_S, STAGE2_DEADLINE_S } from '../game/config'
import type { PlayerHand } from '../game/rules'
import type { RoundLog } from '../game/engine'
import { VIDEO_ASPECT, HandStore, useHandInput, type HandFrame, type WebcamStage } from '../spikes/hand/handInput'
import { CONTACT_DEPTH, Calibration, cameraPoint, fingertipInside, floorAt, handExit } from './cameraInput'
import type { HandFrames } from './handFrames'
import { StagePlayer, WALK, type Visit } from './presentation'
import { StageSound } from './sound'
import { StageScene, type PanelAreas } from './StageScene'

const HAND = { rock: '바위', paper: '보', scissors: '가위', 'scissors-bound': '묶은 가위' } satisfies Record<PlayerHand, string>
const RESULT = { draw: '비김', lose: '패배', win: '승리' } as const
const RECORD = { draw: '무', lose: '패', win: '승' } as const
const CREDIT = '「괴담에 떨어져도 출근을 해야 하는구나」 비공식 비영리 팬 창작'

function CameraInput({ store, deviceId, onDevice, sampleEpoch, onCapture, onSample, onStatus, onError }: {
  store: HandStore
  deviceId: string
  onDevice: (id: string) => void
  onCapture: () => void
  sampleEpoch: () => number
  onSample: (frame: HandFrame | null, t: number) => void
  onStatus: (s: string) => void
  onError: (error: unknown, stage: WebcamStage) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  useHandInput({
    source: 'webcam', engine: 'hands', store, videoRef: video, deviceId, onDevice, watchStream: true,
    onCommit: () => {}, onStatus, onCapture, onSample, onError, sampleEpoch,
  })
  return <video ref={video} muted playsInline hidden aria-hidden="true" />
}

function RoundHistory({ rounds }: { rounds: RoundLog[] }) {
  if (!rounds.length) return null
  return <aside className="stage-log" aria-label="라운드 기록" aria-live="polite">
    <table>
      <caption>지난 승부</caption>
      <thead><tr><th scope="col">판</th><th scope="col">나</th><th scope="col">거울</th><th scope="col">결과</th></tr></thead>
      <tbody>{rounds.map((round, i) => {
      const number = rounds.slice(0, i + 1).filter(r => r.stage === round.stage).length
      return <tr key={i}>
        <th scope="row">{round.stage === 2 && 'Ⅱ · '}{String(number).padStart(2, '0')}</th>
        <td>{round.hand ? HAND[round.hand] : '—'}</td>
        <td>{round.ghost ? HAND[round.ghost] : '—'}</td>
        <td>{RECORD[round.outcome]}</td>
      </tr>
      })}</tbody>
    </table>
  </aside>
}

function CabinOverlay({ overlay, subdued }: { overlay: RefObject<HTMLDivElement | null>; subdued: boolean }) {
  return <div ref={overlay} className="cctv-frame" aria-hidden="true" data-subdued={subdued}>
    <i /><i /><i /><i />
    <span className="cctv-rec">REC</span>
  </div>
}

function MirrorQuestion({ player }: { player: StagePlayer }) {
  const { question } = player.state
  const paused = player.paused
  useLayoutEffect(() => {
    // Q starts only after the controls mount in an interactive view.
    if (question && !paused && player.state.questionReadyAt === null) player.send({ type: 'question-ready' })
  }, [player, question, paused])
  if (!question || !player.round) return null
  const choices = question.kind === 'any' ? ['응', '아니'] : ['사실대로 말한다', '거짓말한다']
  return <section className="mirror-question" aria-labelledby="mirror-prompt">
    <div><h2 id="mirror-prompt">{question.text}</h2><span>{player.secondsLeft}초</span></div>
    <div>{choices.map((choice, i) =>
      <button className="stage-button" key={choice} onClick={() => player.answer(i ? 'lie' : 'truth')}>{choice}</button>)}</div>
  </section>
}

function DuelHud({ player, mine, ghost }: { player: StagePlayer } & HandFrames) {
  const { phase, round, view, history, state } = player
  if (view === 'no13') {
    if (phase === 'instruction') return <div className="second-rules">
      <h2>이번 준비는 {STAGE2_DEADLINE_S}초입니다.</h2>
      <p>지면 {QUESTION_TIMEOUT_S}초 안에 질문에 답하세요.</p>
      <button className="stage-button" onClick={() => player.continueSecond()}>계속</button>
    </div>
    return player.thought && <p className="duel-thought">{player.thought}</p>
  }
  if (phase === 'ready' || phase === 'change') return null
  if (view === 'question') return <MirrorQuestion player={player} />
  if (view === 'realization') return <>
    <p className="duel-thought">{phase === 'refocus' ? '다시, 손을 내자.'
      : state.answers === 1 ? '저 손이 가위를 낸 적이 있던가.' : '확실해. 저 손은 가위를 못 낸다.'}</p>
    {player.canSkipReflection && <button className="stage-button stage-reread" onClick={() => player.refocus()}>넘기기</button>}
  </>
  const stage = view === 'stage2' ? 2 : 1
  const preparing = phase === 'input'
  const rhythm = phase === 'throw'
  const showing = phase === 'result'
  const duel = state.duel
  const recognized = duel ? duel.recognized !== 'none' : !!state.hand.gesture
  const roundNumber = history.filter(entry => entry.stage === stage).length + 1
  const handMissing = (preparing || rhythm) && !state.hand.present
  const returning = handMissing || (rhythm && duel?.phase === 'missing-at-beat')
  const retrying = rhythm && duel?.phase === 'beats' && duel.beat === -1 && duel.attempt === 2
  const warning = returning ? '손을 다시 보여 주세요' : retrying ? '수 미인식 · 한 번 더' : null
  const verdict = showing && round ? RESULT[round.outcome] : null
  const seconds = player.inputSeconds
  const emphasis = seconds > 5 || seconds <= 0 ? undefined : seconds > 3 ? 'near' : 'urgent'
  return <>
    {preparing && <>
      <div className="cctv-round">{stage}라운드 · {String(roundNumber).padStart(2, '0')}판</div>
      <div className="cctv-time" aria-label={`준비 시간 ${seconds}초 남음`}>
        준비 <span data-emphasis={emphasis}>{seconds}</span>초
      </div>
    </>}
    {showing && <RoundHistory rounds={history} />}
    {(warning || verdict) && <section className="duel-guide" aria-label="대결 상태" role="status"
      data-warning={!!warning} data-outcome={!!verdict}>
      <h2>{warning ?? verdict}</h2>
      {returning && state.hand.lostWarned && <p>손이 계속 안 보이면 끝입니다.</p>}
    </section>}
    {handMissing && <div className="empty-hand" data-urgent={state.hand.lostWarned} aria-hidden="true" />}
    <div className="hand-frame hand-frame-mine" ref={mine}>
      <span>내 손{showing && round?.hand ? ` · ${HAND[round.hand]}`
        : preparing && state.hand.present ? (recognized ? ' · 인식됨' : ' · 읽는 중') : ''}</span>
    </div>
    <div className="hand-frame hand-frame-ghost" ref={ghost}>
      <span>귀신 손{showing && round?.ghost ? ` · ${HAND[round.ghost]}` : ''}</span>
    </div>
  </>
}

class SpaceBoundary extends Component<{ children: ReactNode; onError: (stage: 'space' | 'render') => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error) {
    this.props.onError(/WebGL|rendering context/i.test(error.message) ? 'render' : 'space')
  }
  render() { return this.state.failed ? null : this.props.children }
}

export function StageGame({ onRetry, visit }: { onRetry: () => void; visit: Visit }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [sound] = useState(() => new StageSound())
  const [player] = useState(() => new StagePlayer(redraw, cue => sound.play(cue), visit))
  const [store, setStore] = useState(() => new HandStore())
  const [calibration, setCalibration] = useState(() => new Calibration())
  const [camera, setCamera] = useState({ key: 0, deviceId: '' })
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('permission')
  const [deviceReady, setDeviceReady] = useState(false)
  const originalDevice = useRef<string | null>(null)
  const [failure, setFailure] = useState<EntryFailure | null>(() =>
    window.WebGL2RenderingContext ? null : { name: 'SpaceError', stage: 'render' })
  const [restartNeeded, setRestartNeeded] = useState(false)
  const [rendererReady, setRendererReady] = useState(false)
  const [spaceReady, setSpaceReady] = useState(false)
  const [spaceKey, setSpaceKey] = useState(0)
  const [wait, setWait] = useState(0)
  const waitAt = useRef(0)
  const clockEpoch = useRef(0)
  const last = useRef<HandFrame | null>(null)
  const lastFloor = useRef<number | null>(null)
  const targets = useRef<PanelAreas>({ floors: [], open: null })
  const cursor = useRef<HTMLDivElement>(null)
  const mine = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const frames = useMemo(() => ({ mine, ghost }), [])
  const view = player.view
  const calibrating = view === 'calibration'
  const start = useCallback(() => {
    void sound.unlock()
    waitAt.current = player.now()
    player.send({ type: 'warning-ack' })
  }, [player, sound])
  const checkSound = useCallback(async () => {
    const audible = await sound.unlock()
    if (audible) sound.play('pulse')
    return audible
  }, [sound])
  useEntryManual(view === 'warning' && !failure, spaceReady && !failure, start, checkSound)

  const suspend = useCallback(() => {
    player.suspend()
    sound.suspend()
    clockEpoch.current++
    last.current = null
    lastFloor.current = null
    store.debounce.reset()
    setDeviceReady(false)
  }, [player, sound, store])

  useEffect(() => () => sound.close(), [sound])
  useEffect(() => {
    if (view === 'warning') return
    const visibility = () => {
      if (document.hidden) suspend()
    }
    document.addEventListener('visibilitychange', visibility)
    visibility()
    return () => document.removeEventListener('visibilitychange', visibility)
  }, [suspend, view])

  useEffect(() => {
    let id = 0
    const raf = () => {
      if (!document.hidden) {
        const wasPaused = player.paused
        if (player.phase === 'walk-back' && !player.paused && targets.current.open) {
          const point = last.current && cameraPoint(last.current.landmarks[8])
          showFingertip(cursor, point)
          const inside = !!point && fingertipInside(point, targets.current.open, player.state.holdButtonInside)
          if (inside !== player.state.holdButtonInside) player.send({ type: 'hold-button', inside })
        }
        player.tick()
        if (wasPaused && !player.paused) void sound.unlock()
      }
      id = requestAnimationFrame(raf)
    }
    id = requestAnimationFrame(raf)
    return () => cancelAnimationFrame(id)
  }, [player, sound])

  useEffect(() => {
    if (!calibrating) return
    const id = window.setInterval(() => setWait(Math.max(0, player.now() - waitAt.current)), 250)
    return () => clearInterval(id)
  }, [calibrating, player])

  useEffect(() => {
    if (calibrating && spaceReady && calibration.scissors && calibration.reachPalm && !failure && !player.paused)
      player.send({ type: 'calibrated', scissors: calibration.scissors })
  })

  function sample(frame: HandFrame | null) {
    if (document.hidden || !player.cameraNeeded) return
    const { confirmed, raw, committedScissors } = store
    setDeviceReady(true)
    setCameraStatus('ready')
    const palm = frame ? palmLength2D(frame.landmarks, VIDEO_ASPECT) : 0
    const reach = calibration.depth(palm)
    if (player.view === 'calibration' && !player.paused) {
      const prior = calibration.index
      calibration.sample(player.now(), !!frame, confirmed === 'none' ? null : confirmed, committedScissors, palm)
      if (prior !== calibration.index) sound.play('pulse')

      redraw()
    }

    const hand = {
      type: 'hand' as const, present: !!frame, gesture: confirmed === 'none' ? null : confirmed,
      touching: reach >= CONTACT_DEPTH, kind: store.rawScissors, candidate: raw === 'none' ? null : raw, exit: frame ? undefined : handExit(last.current?.landmarks),
    }
    player.observeHand(hand, reach)
    last.current = frame

    if (player.view === 'boarding' && !player.paused) {
      const point = frame ? cameraPoint(frame.landmarks[8]) : null
      showFingertip(cursor, point)
      const floor = point ? floorAt(point, targets.current.floors, lastFloor.current) : null
      if (floor !== lastFloor.current) player.send({ type: 'panel', floor })
      lastFloor.current = floor
    }
  }

  function cameraFailure(error: unknown, stage: WebcamStage) {
    if (!player.cameraNeeded) return
    if (player.view !== 'calibration') suspend()
    const name = error instanceof Error ? error.name : 'Error'
    setFailure({ name, stage })
    setDeviceReady(false)
    if (!calibrating && (!originalDevice.current || name === 'OverconstrainedError')) setRestartNeeded(true)
  }

  const failSpace = useCallback((stage: 'space' | 'render') => {
    setSpaceReady(false)
    if (player.view !== 'warning' && player.view !== 'calibration') suspend()
    setFailure({ name: 'SpaceError', stage })
  }, [player, suspend])

  function retryCamera() {
    setFailure(null)
    clockEpoch.current++
    setStore(new HandStore())
    if (calibrating) {
      originalDevice.current = null
      setCalibration(new Calibration())
    }
    setDeviceReady(false)
    setCameraStatus('permission')
    waitAt.current = player.now()
    setCamera(c => ({ key: c.key + 1, deviceId: calibrating ? '' : originalDevice.current ?? '' }))
  }

  function retrySpace() {
    if (!window.WebGL2RenderingContext) return failSpace('render')
    if (failure?.stage !== 'render') {
      clearSpaceTextures()
      useGLTF.clear(GHOST_URL)
      useTexture.clear(GHOST_LOOK.detailUrl)
    }
    setFailure(null)
    waitAt.current = player.now()
    setSpaceReady(false)
    setSpaceKey(k => k + 1)
  }

  const gameVisible = view !== 'warning' && !calibrating
  const scare = view === 'end-jumpscare' && player.now() - player.entered < WALK.scare
  const laterBoundary = view === 'no99' || view === 'end-death'
  const showEnding = view === 'end-home' || view === 'end-absent' || view === 'end-jumpscare' && !scare
  const failureCopy = failure && entryFailure(failure)
  const spaceFailed = failure?.stage === 'space' || failure?.stage === 'render'
  const canContinue = spaceReady && (!player.cameraNeeded || deviceReady) && !restartNeeded
  const cabin = view === 'boarding' || view === 'ascend' || view === 'panel-ride' || view === 'stage1'
    || view === 'no13' || view === 'stage2' || view === 'question' || view === 'realization' || view === 'no11'
    || view === 'no10' || view === 'no3'
  return <main className={`stage-shell ${gameVisible ? 'stage-playing' : 'stage-entry'}`} data-scene={view}
    data-phase={gameVisible ? player.phase : undefined}
    data-paused={player.paused} data-door={player.duel ? player.doorStage : 'normal'}
    onKeyDown={event => {
      if (event.target instanceof HTMLButtonElement && (event.key === 'Enter' && event.repeat
        || event.key === ' ' && event.target.closest('.stage-view'))) event.preventDefault()
    }}>
    <div className={`stage-view${!gameVisible ? ' stage-preload' : ''}`} aria-hidden={!gameVisible || !!failure || player.paused}
      inert={!gameVisible || !!failure || player.paused}>
      <div className="stage-scene">
        <SpaceBoundary key={spaceKey} onError={failSpace}>
          <StageScene player={player} store={store} targets={targets} frames={frames} overlay={overlay} onReady={setSpaceReady}
            onError={failSpace} onDoorPan={sound.setDoorPan} onRendererReady={setRendererReady} />
        </SpaceBoundary>
      </div>
      {gameVisible && cabin && <CabinOverlay overlay={overlay} subdued={player.phase === 'throw'} />}
      {view === 'corridor' && player.calledLiftAt === null && (player.canCall ?
        <div className="stage-caption call-caption">
          <p>불은 켜져 있다. 한 번 불러 볼까.</p>
          <button className="stage-button" onClick={() => player.callLift()}>엘리베이터 부르기</button>
        </div> : <p className="duel-thought">수리 중이라더니…</p>)}
      {view === 'corridor' && player.calledLiftAt !== null && !player.actualDoor &&
        <div className="stage-caption call-caption"><p>호출됨</p></div>}
      {(view === 'boarding' || player.phase === 'walk-back' || view === 'no11') &&
        <div className="stage-fingertip" hidden ref={cursor} aria-hidden="true" />}
      {view === 'boarding' && <p className="duel-thought">문이 닫힌다.</p>}
      {view === 'ascend' && player.phase === 'turn' && <p className="duel-thought">누른 게 없는데.</p>}
      {view === 'no3' && <GlassQuestion player={player} />}
      {(view === 'stage1' || view === 'no13' || view === 'stage2' || view === 'question' || view === 'realization') &&
        <DuelHud player={player} {...frames} />}
      {view === 'panel-ride' && <div className="stage-caption">
        <p>{player.rideFloor === 1 ? '1층입니다.' : `${player.rideFloor}층으로 올라갑니다.`}</p>
      </div>}
      {view === 'no11' && <button className="stage-link stage-reread" onClick={onRetry}>다시 하기</button>}
      {view === 'no10' && <p className="duel-thought">계단으로 향한다.</p>}
      {(showEnding || laterBoundary) && <div className={view === 'end-jumpscare' ? 'stage-modal' : 'stage-caption'}>
        {view === 'no99' && <p>세 번째 대답이 끝났습니다.</p>}
        {view === 'end-death' && <>
          <h1>거울은 더 기다리지 않았다.</h1>
          <p>{player.route?.on === 'answer-lie' ? '거짓으로 답함'
            : '대답 시간 초과'}</p>
        </>}
        {view === 'end-home' && <h1>무사히 돌아왔다.</h1>}
        {view === 'end-absent' && <><h1>불참</h1><p>{player.rideFloor}층 · 문이 열렸다. 아무 일도 일어나지 않았다.</p></>}
        {view === 'end-jumpscare' && <h1>손을 {HAND_LOST_SCARE_S}초 동안 찾지 못했습니다.</h1>}
        {(view !== 'end-absent' || player.mayRetryAbsent) &&
          <button className="stage-button" onClick={onRetry}>다시 하기</button>}
        {player.state.ending && <footer>{CREDIT}</footer>}
      </div>}
      {scare && <div className="stage-scare" aria-hidden="true" />}
    </div>

    {rendererReady && player.cameraNeeded && (!failure || spaceFailed) && <CameraInput key={camera.key} store={store}
      deviceId={camera.deviceId} onCapture={() => player.beginCapture()} sampleEpoch={() => clockEpoch.current} onSample={sample} onError={cameraFailure}
      onDevice={id => { originalDevice.current ??= id }}
      onStatus={status => {
        if (status === '인식기 불러오는 중') {
          setCameraStatus('model')
          waitAt.current = player.now()
        }
      }} />}

    {calibrating && !failure && !player.paused && <CalibrateView calibration={calibration} store={store} status={cameraStatus}
      wait={wait} readySpace={spaceReady} capture={() => { calibration.capture(); redraw() }} restart={onRetry}
      retry={cameraStatus === 'model' ? retryCamera : retrySpace} />}
    {(failureCopy || player.paused) && <RecoveryView title={failureCopy?.title ?? '게임이 멈춰 있습니다.'}>
      {failureCopy?.detail && <p>{failureCopy.detail}</p>}
      {restartNeeded ? <p>손 확인부터 다시 시작하면 이번 진행은 사라집니다.</p>
        : failureCopy ? <button className="stage-button" onClick={spaceFailed ? retrySpace : retryCamera}>{failureCopy.action}</button>
          : player.resumeAt !== null ? <p role="status">시선과 손을 준비해 주세요.</p>
            : canContinue ? <button className="stage-button" onClick={() => player.prepareResume()}>계속</button>
              : <p role="status">{!spaceReady ? '복도를 불러오는 중…'
                : cameraStatus === 'permission' ? '카메라 연결을 기다리고 있습니다.'
                  : '손 인식을 준비하고 있습니다.'}</p>}
      <button className={restartNeeded ? 'stage-button' : 'stage-link'} onClick={onRetry}>
        {restartNeeded ? '처음부터 다시 시작' : gameVisible ? '그만하기' : '처음으로'}
      </button>
    </RecoveryView>}
  </main>
}

function showFingertip(cursor: RefObject<HTMLDivElement | null>, point: { x: number; y: number } | null) {
  const node = cursor.current
  if (!node) return
  node.hidden = !point
  if (point) {
    node.style.left = `${point.x * 100}%`
    node.style.top = `${point.y * 100}%`
  }
}
