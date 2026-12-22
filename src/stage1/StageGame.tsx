import { Component, useCallback, useEffect, useMemo, useReducer, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useGLTF, useTexture } from '@react-three/drei'
import { clearSpaceTextures } from '../components/space/surfaces'
import { GHOST_LOOK } from '../spikes/hand/config'
import { GHOST_URL } from '../spikes/hand/GhostHand'
import { STAGE1_HOLD_S } from '../game/config'
import type { PlayerHand } from '../game/rules'
import type { RoundLog } from '../game/engine'
import { HandStore, useHandInput, type HandFrame, type WebcamStage } from '../spikes/hand/handInput'
import { CALIBRATION_GESTURES, Calibration, cameraPoint, floorAt, handExit } from './cameraInput'
import type { HandFrames } from './Hands'
import { StagePlayer, WALK, type Visit } from './presentation'
import { StageSound } from './sound'
import { StageScene, type LookAngles, type PanelAreas } from './StageScene'

const HAND = { rock: '바위', paper: '보', scissors: '가위', 'scissors-bound': '묶은 가위' } satisfies Record<PlayerHand, string>
const RESULT = { draw: '비김', lose: '패', win: '승' } as const
const REASON = { stall: '시간 초과', 'draw-limit': '세 번 연속 보', 'beat-miss': '박자 놓침' } as const
const CREDIT = '「괴담에 떨어져도 출근을 해야 하는구나」 비공식 비영리 팬 창작'
const LOOK_PER_PIXEL = 0.005
const WAIT_NOTICE_MS = 8000
const WAIT_RETRY_MS = 20000

function CameraInput({ store, deviceId, onDevice, sampleEpoch, onSample, onStatus, onError }: {
  store: HandStore
  deviceId: string
  onDevice: (id: string) => void
  sampleEpoch: () => number
  onSample: (frame: HandFrame | null, t: number) => void
  onStatus: (s: string) => void
  onError: (error: unknown, stage: WebcamStage) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  useHandInput({
    source: 'webcam', engine: 'hands', store, videoRef: video, deviceId, onDevice, watchStream: true,
    onCommit: () => {}, onStatus, onSample, onError, sampleEpoch,
  })
  return <video ref={video} muted playsInline hidden aria-hidden="true" />
}

function Card({ children, blocked }: { children: ReactNode; blocked?: boolean }) {
  return <div className="stage-card" inert={blocked}>{children}</div>
}

export function DesktopNotice() {
  return <main className="stage-shell stage-entry"><Card>
    <h1>PC에서 열어 주세요</h1>
    <p>웹캠과 소리가 필요합니다.</p>
  </Card></main>
}

function RoundHistory({ rounds }: { rounds: RoundLog[] }) {
  if (!rounds.length) return null
  return <aside className="stage-log" aria-label="라운드 기록" aria-live="polite">
    <h2>라운드 기록</h2>
    <ol>{rounds.map((round, i) => {
      const number = rounds.slice(0, i + 1).filter(r => r.stage === round.stage).length
      return <li key={i}>
        <span>{round.stage}단계 {number}판</span>
        <span>나 <strong>{round.hand ? HAND[round.hand] : '—'}</strong></span>
        <span>거울 <strong>{round.ghost ? HAND[round.ghost] : '—'}</strong></span>
        <strong data-result={round.outcome}>{RESULT[round.outcome]}</strong>
        {i === rounds.length - 1 && round.reason && <small>{REASON[round.reason]}</small>}
      </li>
    })}</ol>
  </aside>
}

type CameraStatus = 'permission' | 'model' | 'ready'
type Failure = { stage: WebcamStage | 'space' | 'render'; name: string }

const SPACE_LABELS = {
  space: ['복도를 불러오지 못했습니다.', '복도 다시 불러오기'],
  render: ['3D 화면을 열 수 없습니다.', '3D 화면 다시 열기'],
  model: ['손 인식 파일을 불러오지 못했습니다.', '손 인식 다시 준비'],
} as const

function failureMessage({ name, stage }: Failure): readonly [string, string] {
  if (stage === 'space' || stage === 'render' || stage === 'model') return SPACE_LABELS[stage]
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError')
    return ['카메라 사용이 막혀 있습니다. 사이트의 카메라 권한을 허용한 뒤 다시 시도해 주세요.', '권한 다시 요청']
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return ['카메라를 찾지 못했습니다. 연결을 확인해 주세요.', '다시 연결']
  if (stage === 'stream')
    return ['카메라 연결이 끊겼습니다.', '다시 연결']
  return ['카메라를 열 수 없습니다. 사용 중인 앱을 닫고 다시 시도해 주세요.', '다시 연결']
}

function CalibrateView({ calibration, store, status, wait, readySpace, canFinish, restart, retry, blocked }: {
  calibration: Calibration; store: HandStore; status: CameraStatus; wait: number; readySpace: boolean
  canFinish: boolean; restart: () => void; retry: () => void; blocked: boolean
}) {
  const { index, failures, warn } = calibration
  const ready = status === 'ready'
  const caption = status === 'permission' ? '카메라 사용을 허용해 주세요.'
    : status === 'model' ? '카메라 연결됨 · 손 인식 준비 중'
      : canFinish ? '손 확인 완료 · 복도를 불러오는 중'
        : `한 손으로 ${HAND[CALIBRATION_GESTURES[index]]} 모양을 보여 주세요.`
  const frame = ready && !canFinish ? store.frame : null
  return <Card blocked={blocked}>
    <h1>손 인식 확인</h1>
    <p role="status">{caption}</p>
    {wait >= WAIT_NOTICE_MS && (!ready || canFinish && !readySpace) && <p>시간이 걸리고 있습니다.</p>}
    {ready && !canFinish && <>
      <ol className="stage-calibration" aria-label="손 모양 확인 순서">
        {CALIBRATION_GESTURES.map((g, i) => <li key={g} data-step={i < index ? 'done' : i === index ? 'current' : 'pending'}
          aria-current={i === index ? 'step' : undefined}>{HAND[g]}</li>)}
      </ol>
      {frame && <div className="calibration-hand">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          {CALIBRATION_BONES.map(([a, b]) => <line key={`${a}-${b}`} x1={100 - frame.landmarks[a].x * 100} y1={frame.landmarks[a].y * 100}
            x2={100 - frame.landmarks[b].x * 100} y2={frame.landmarks[b].y * 100} />)}
          {frame.landmarks.map((p, i) => <circle key={i} cx={100 - p.x * 100} cy={p.y * 100} r="1.7" />)}
        </svg>
        <span>{store.confirmed === 'none' ? '읽는 중' : HAND[store.confirmed]}</span>
      </div>}
      {warn ? <p className="stage-helper">손 전체가 보이게 밝은 곳에서 화면 가운데로 옮겨 주세요.</p>
        : failures >= 2 ? <p className="stage-helper">검지와 중지를 펴 보세요.</p>
          : <p>팔꿈치를 편하게 받쳐도 됩니다.</p>}
    </>}
    {wait >= WAIT_RETRY_MS && (status === 'model' || canFinish && !readySpace) &&
      <button className="stage-button" onClick={retry}>다시 준비</button>}
    <button className="stage-link" onClick={restart}>처음으로</button>
  </Card>
}

const CALIBRATION_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10],
  [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
]

function DuelHud({ player, mine, ghost }: { player: StagePlayer } & HandFrames) {
  const { phase, round, look, view, history } = player
  const picking = phase === 'input'
  const decided = phase === 'locked' || phase === 'throw'
  const showing = player.showsResult
  const hand = player.state.bound && player.state.hand.present ? 'scissors-bound' : player.state.hand.gesture
  const caption = showing && round ? RESULT[round.outcome]
    : view === 'no13' ? player.explanation ?? '최고층'
      : phase === 'ready' ? (history.length ? '다음 판 준비' : '1판 준비')
        : picking ? '수 고르기' : decided && round?.hand ? `${HAND[round.hand]} 확정`
          : phase === 'beat-wait' ? '박자 대기'
            : phase === 'beat-react' ? '모양을 읽는 중' : '대기'
  const roundNumber = showing ? history.length : history.length + 1
  return <>
    <div className="duel-backdrop" />
    <section className="duel-system" aria-label="대결 상태" data-outcome={showing ? round?.outcome : undefined}>
      <span className="duel-system-label">[시스템]</span>
      {view === 'stage1' && phase !== 'explain' && <div className="duel-round-title">{roundNumber}판</div>}
      <div className="duel-phase" role="status">{caption}</div>
      {phase === 'ready' && history.length === 0 && <p>거울과 가위바위보</p>}
      {picking && <>
        <div className="duel-time"><span>{player.inputSeconds || '—'}</span>초</div>
        <p>같은 수 {STAGE1_HOLD_S}초 · 마감엔 그때 읽힌 수</p>
        {!player.state.hand.present && <p>손을 기다리는 중</p>}
      </>}
      {view === 'stage2' && phase === 'beat-wait' && !showing && hand && <p>지금 {HAND[hand]}</p>}
      {showing && round && <p>나 {round.hand ? HAND[round.hand] : '—'} · 거울 {round.ghost ? HAND[round.ghost] : '—'}
        {round.reason && <> · {REASON[round.reason]}</>}</p>}
    </section>
    <RoundHistory rounds={history} />
    <div className="hand-frame hand-frame-mine" ref={mine} data-locked={decided || showing}>
      <span>나 <strong>{decided || showing ? round?.hand && HAND[round.hand] : hand ? HAND[hand] : '읽는 중'}</strong></span>
    </div>
    <div className="hand-frame hand-frame-ghost" ref={ghost} data-locked="true">
      <span>거울 <strong>{showing && round?.ghost ? HAND[round.ghost] : ''}</strong></span>
    </div>
    {player.thought && <p className="duel-thought">{player.thought}</p>}
    {(player.canLook || look !== 'idle') && <div className="duel-look">
      {player.lookSoon && look === 'active' && <p>곧 거울로 돌아갑니다.</p>}
      {player.firstLook && look === 'idle' && <p>누른 뒤 드래그</p>}
      <button className="stage-button" disabled={look === 'returning'} onClick={() => player.toggleLook()}>
        {look === 'active' ? '돌아가기' : look === 'returning' ? '돌아가는 중' : '둘러보기'}
      </button>
    </div>}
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
  const [failure, setFailure] = useState<Failure | null>(null)
  const [restartNeeded, setRestartNeeded] = useState(false)
  const [rendererReady, setRendererReady] = useState(false)
  const [spaceReady, setSpaceReady] = useState(false)
  const [spaceKey, setSpaceKey] = useState(0)
  const [soundFailed, setSoundFailed] = useState(false)
  const [wait, setWait] = useState(0)
  const waitAt = useRef(0)
  const clockEpoch = useRef(0)
  const last = useRef<HandFrame | null>(null)
  const lastFloor = useRef<number | null>(null)
  const targets = useRef<PanelAreas>({ floors: [], open: null })
  const cursor = useRef<HTMLDivElement>(null)
  const mine = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const frames = useMemo(() => ({ mine, ghost }), [])
  const angles = useRef<LookAngles>({ x: 0, y: 0 })
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const sceneNode = useRef<HTMLDivElement>(null)
  const releaseDrag = useCallback(() => {
    const id = drag.current?.id
    drag.current = null
    if (id !== undefined && sceneNode.current?.hasPointerCapture(id)) sceneNode.current.releasePointerCapture(id)
  }, [])
  const view = player.view
  const calibrating = view === 'calibration'

  const suspend = useCallback(() => {
    player.suspend()
    sound.suspend()
    clockEpoch.current++
    last.current = null
    lastFloor.current = null
    releaseDrag()
    store.debounce.reset()
    setDeviceReady(false)
  }, [player, releaseDrag, sound, store])

  useEffect(() => () => sound.close(), [sound])
  useEffect(() => {
    if (player.look !== 'active') releaseDrag()
  }, [player.look, releaseDrag])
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
    if (calibrating && spaceReady && calibration.scissors && !failure && !player.paused)
      player.send({ type: 'calibrated', scissors: calibration.scissors })
  })

  function sample(frame: HandFrame | null) {
    if (document.hidden || !player.cameraNeeded) return
    const { confirmed, raw, committedScissors } = store
    setDeviceReady(true)
    setCameraStatus('ready')
    if (player.view === 'calibration' && !calibration.scissors && !player.paused) {
      const prior = calibration.index
      calibration.sample(player.now(), !!frame, confirmed === 'none' ? null : confirmed, committedScissors)
      if (prior !== calibration.index || calibration.scissors) sound.play('beat')
      if (calibration.scissors) waitAt.current = player.now()
      redraw()
    }
    const previous = player.latestHand
    const hand = {
      type: 'hand' as const, present: !!frame, gesture: confirmed === 'none' ? null : confirmed,
      candidate: raw === 'none' ? null : raw, exit: frame ? undefined : handExit(last.current?.landmarks),
    }
    if (!previous || previous.present !== hand.present || previous.gesture !== hand.gesture || previous.candidate !== hand.candidate)
      player.observeHand(hand)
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

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (player.paused || player.look !== 'active' || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (player.paused || player.look !== 'active' || start?.id !== event.pointerId) {
      drag.current = null
      return
    }
    angles.current.x = Math.atan2(
      Math.sin(angles.current.x - (event.clientX - start.x) * LOOK_PER_PIXEL),
      Math.cos(angles.current.x - (event.clientX - start.x) * LOOK_PER_PIXEL),
    )
    angles.current.y = Math.max(-1.44, Math.min(1.44, angles.current.y - (event.clientY - start.y) * LOOK_PER_PIXEL))
    start.x = event.clientX
    start.y = event.clientY
  }

  const sceneMounted = view !== 'warning'
  const gameVisible = sceneMounted && !calibrating
  const scare = view === 'end-jumpscare' && player.now() - player.entered < WALK.scare
  const arrived3 = view === 'no3' && player.now() - player.entered >= WALK.doorOpen + WALK.exit
  const laterBoundary = view === 'question' || view === 'end-death' || arrived3
  const showEnding = view === 'end-absent' || view === 'end-jumpscare' && !scare
  const spaceFailed = failure?.stage === 'space' || failure?.stage === 'render'
  const canContinue = spaceReady && (!player.cameraNeeded || deviceReady) && !restartNeeded
  return <main className={`stage-shell ${gameVisible ? 'stage-playing' : 'stage-entry'}`} data-scene={view}
    data-phase={gameVisible ? player.phase : undefined} data-look={player.look}
    data-paused={player.paused} data-door={player.duel ? player.doorStage : 'normal'}
    onKeyDown={event => {
      if (event.target instanceof HTMLButtonElement && ((event.key === 'Enter' && event.repeat) || event.key === ' '))
        event.preventDefault()
    }}>
    {sceneMounted && <div className={`stage-view${calibrating ? ' stage-preload' : ''}`} aria-hidden={calibrating || !!failure || player.paused}
      inert={calibrating || !!failure || player.paused}>
      <div className="stage-scene" ref={sceneNode} onPointerDown={startDrag} onPointerMove={moveDrag}
        onLostPointerCapture={() => { drag.current = null }} onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}>
        <SpaceBoundary key={spaceKey} onError={failSpace}>
          <StageScene player={player} store={store} targets={targets} angles={angles} frames={frames} onReady={setSpaceReady}
            onError={failSpace} onDoorPan={sound.setDoorPan} onRendererReady={setRendererReady} />
        </SpaceBoundary>
      </div>
      {view === 'corridor' && (player.calledLiftAt === null || !player.actualDoor || visit.boarded) && <div className="stage-caption">
        {player.calledLiftAt === null ? <>
          <p><i>전기는 아직 들어온다.</i></p>
          <button className="stage-button" onClick={() => player.callLift()}>엘리베이터 부르기</button>
          <p>클릭하면 자동으로 탑승합니다.</p>
        </> : <>
          {!player.actualDoor && <p>호출됨</p>}
          {visit.boarded && <button className="stage-button" onClick={() => player.skipBoarding()}>탑승까지 넘기기</button>}
        </>}
      </div>}
      {view === 'boarding' && <>
        <div className="stage-fingertip" hidden ref={cursor} aria-hidden="true" />
        <p className="duel-thought">문이 닫힌다.</p>
      </>}
      {view === 'ascend' && player.phase === 'turn' && <p className="duel-thought">누른 게 없는데.</p>}
      {view === 'no3' && !arrived3 && <p className="duel-thought">밖이 조용하다.</p>}
      {player.explanation && player.phase === 'explain' && <div className="stage-caption stage-system">
        <p><span>[시스템]</span> {player.explanation}</p>
        <button className="stage-button" onClick={() => player.skipExplanation()}>설명 넘기기</button>
      </div>}
      {player.mayReread && <button className="stage-button stage-reread" onClick={() => player.readExplanation()}>설명 다시 보기</button>}
      {((view === 'stage1' && player.phase !== 'explain') || view === 'no13' || view === 'stage2' || view === 'question') &&
        <DuelHud player={player} mine={mine} ghost={ghost} />}
      {view === 'panel-ride' && <div className="stage-caption">
        <p>{player.rideFloor === 1 ? '1층입니다.' : `${player.rideFloor}층으로 올라갑니다.`}</p>
      </div>}
      {(showEnding || laterBoundary) && <div className={view === 'end-jumpscare' ? 'stage-modal' : 'stage-caption'}>
        {arrived3 && <><p>엘리베이터에서 내려 복도 끝 유리창 앞에 섰다.</p><p>현재 빌드의 플레이는 유리창 앞까지입니다.</p></>}
        {view === 'question' && <p>질문 장면에 도착했습니다. 현재 빌드의 플레이는 여기까지입니다.</p>}
        {view === 'end-death' && <p>거울의 박자를 놓쳤다.</p>}
        {view === 'end-absent' && <><h1>불참</h1><p>{player.rideFloor}층 · 문이 열렸다. 아무 일도 일어나지 않았다.</p></>}
        {view === 'end-jumpscare' && <h1>손이 사라졌다</h1>}
        {(view !== 'end-absent' || player.mayRetryAbsent) &&
          <button className="stage-button" onClick={onRetry}>다시 하기</button>}
        {player.state.ending && <footer>{CREDIT}</footer>}
      </div>}
      {scare && <div className="stage-scare" aria-hidden="true" />}
    </div>}

    {rendererReady && player.cameraNeeded && (!failure || spaceFailed) && <CameraInput key={camera.key} store={store}
      deviceId={camera.deviceId} sampleEpoch={() => clockEpoch.current} onSample={sample} onError={cameraFailure}
      onDevice={id => { originalDevice.current ??= id }}
      onStatus={status => {
        if (status === '인식기 불러오는 중') {
          setCameraStatus('model')
          waitAt.current = player.now()
        }
      }} />}

    {view === 'warning' && <Card blocked={!!failure || player.paused}>
      <h1>거울을 보지 마세요</h1>
      <p>갑자기 놀라는 장면과 붉은빛 깜박임이 있습니다. 소리를 켜 주세요.</p>
      <p>웹캠으로 손 위치와 모양을 읽습니다. 영상과 손 좌표를 저장하거나 보내지 않습니다.</p>
      <button className="stage-button" onClick={() => {
        if (!window.WebGL2RenderingContext) return failSpace('render')
        void sound.unlock().then(ok => setSoundFailed(!ok))
        waitAt.current = player.now()
        player.send({ type: 'warning-ack' })
      }}>카메라 켜고 시작</button>
      <button className="stage-link" onClick={async () => {
        const ok = await sound.unlock()
        setSoundFailed(!ok)
        if (ok) sound.play('beat')
      }}>{soundFailed ? '소리 다시 켜기' : '소리 확인'}</button>
      <footer>{CREDIT}</footer>
    </Card>}
    {calibrating && <CalibrateView calibration={calibration} store={store} status={cameraStatus}
      wait={wait} blocked={!!failure || player.paused} readySpace={spaceReady} canFinish={!!calibration.scissors} restart={onRetry}
      retry={cameraStatus === 'model' ? retryCamera : retrySpace} />}
    {(failure || player.paused) && <div className="stage-modal" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
      <Card>
        <h1 id="recovery-title">{failure ? failureMessage(failure)[0] : '게임이 멈춰 있습니다.'}</h1>
        {restartNeeded ? <p>손 확인부터 다시 시작하면 이번 진행은 사라집니다.</p>
          : failure ? <button className="stage-button" onClick={spaceFailed ? retrySpace : retryCamera}>
            {failureMessage(failure)[1]}
          </button>
            : player.resumeAt !== null ? <p role="status">시선과 손을 준비해 주세요.</p>
              : canContinue ? <button className="stage-button" onClick={() => player.prepareResume()}>계속</button>
                : <p role="status">{spaceReady ? '정상 카메라 화면을 기다리고 있습니다.' : '3D 화면을 준비하고 있습니다.'}</p>}
        <button className={restartNeeded ? 'stage-button' : 'stage-link'} onClick={onRetry}>
          {restartNeeded ? '손 확인부터 다시 시작' : calibrating || view === 'warning' ? '처음으로' : '그만하기'}
        </button>
      </Card>
    </div>}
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
