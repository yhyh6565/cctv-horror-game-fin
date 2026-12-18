// 손 스파이크 화면 (YEO-2701). 시험 코드 — 앱에 그대로 넣지 않는다.
// 열기: npm run dev 뒤 /spike-hand.html  (웹캠: ?source=webcam)
// 키: 1 보 · 2 바위 · 3 가위(검지+중지) · 4 가위(엄지+검지) · M 대기/판 · Space 가짜 손 멈춤
// 녹화: R(또는 버튼) 시작·끝 → recordings/hand/에 저장. 녹화 중 Space(또는 버튼) = 다음 자세
// 웹캠 인식기: 기본 구 MediaPipe Hands, ?engine=gesture면 공식 Gesture Recognizer(기본 손 모양도 같이 본다)
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import {
  CAMERA_FOV_DEG, DEFAULT_PALM_LEN_M, DEPTH_SMOOTHING, EXTENDED_SUM_DEG, FIST_DEG, GESTURE_COLOR, GESTURE_DEBOUNCE_MS,
  GLASS_Z, HAND_TRACKING_HZ, LOOK_VIEWS, POSITION_SMOOTHING, THUMB_STRAIGHT_DEG,
} from './config'
import { Glass } from './Glass'
import { FakeHand } from './fakeHand'
import { GhostController, type GhostOutput, type Mode } from './ghostRule'
import { GhostHand } from './GhostHand'
import { HologramHand } from './HologramHand'
import { HandStore, handFlex, useHandInput, VIDEO_ASPECT, type Engine, type EngineGesture, type Source } from './handInput'
import { basisFromPoints, handToWorld, type HandWorld } from './handSpace'
import {
  FINGERS, LONG_FINGERS, type ClassifyDetail, type Finger, type FlexAngles, type Gesture, type LongFinger, type ScissorsKind,
} from './landmarks'
import { ClipRecorder, RECORD_STEPS, saveClip, type RecordedClip } from './recording'

/** 렌더 루프가 프레임마다 쓰고 읽는 값 */
export interface SharedPose {
  holo: HandWorld | null
  ghost: GhostOutput | null
  raw: Gesture
  /** 손목→중지 뿌리 실제 길이. 귀신 손 모델을 읽으면 그 값으로 바뀐다 */
  palmLen: number
}

const params = new URLSearchParams(location.search)
const LABEL: Record<Gesture, string> = { paper: '보', rock: '바위', scissors: '가위', none: '—' }
const FINGER_LABEL: Record<LongFinger, string> = { index: '검지', middle: '중지', ring: '약지', pinky: '새끼' }
/**
 * 모습 확인용(?ghostPose=rock|paper|scissors): 귀신 손을 규칙 대신 그 모양으로 세운다. 게임 규칙에는 안 쓴다.
 * 가위는 검지·중지를 펴고 나머지(엄지 포함)는 주먹 각도.
 */
const LOOK_POSE = params.get('ghostPose') as Exclude<Gesture, 'none'> | null
function lookPose(g: Exclude<Gesture, 'none'>): GhostOutput {
  const open = (f: Finger) => g === 'paper' || (g === 'scissors' && (f === 'index' || f === 'middle'))
  const pick = (f: Finger) => (open(f) ? [0, 0, 0] : [...FIST_DEG[f]])
  const zero = () => [0, 0, 0]
  return {
    action: 'mirror',
    base: Object.fromEntries(FINGERS.map((f) => [f, pick(f)])) as unknown as FlexAngles,
    tremble: Object.fromEntries(FINGERS.map((f) => [f, zero()])) as unknown as FlexAngles,
    freezePose: false,
  }
}
/** 모습 확인용: ?zoom=3이면 카메라를 그 배율로 당긴다, ?holo=0이면 내 손 홀로그램을 숨긴다 */
const ZOOM = Number(params.get('zoom')) || 1
const SHOW_HOLO = params.get('holo') !== '0'
const VIEW = LOOK_VIEWS[(params.get('view') as keyof typeof LOOK_VIEWS) || 'front'] ?? LOOK_VIEWS.front

const ACTION_LABEL = { mirror: '따라 함', open: '혼자 폄', 'scissors-fail': '펴다 말려 주먹', hesitate: '멈칫' }

interface Stats { fps: number; trackHz: number; dpr: number; width: number; height: number }
declare global {
  interface Window {
    __spike?: {
      setGesture: (g: Gesture, k?: ScissorsKind) => void
      setMode: (m: Mode) => void
      setMoving: (b: boolean) => void
      stats: Stats
      action: () => string
    }
  }
}

function Scene({ store, mode, pose: poseRef, onTick, onLabel }: {
  store: HandStore; mode: Mode; pose: RefObject<SharedPose>; onTick: (s: Stats) => void
  onLabel: (action: string, raw: Gesture) => void
}) {
  const { size, gl } = useThree()
  const ctrl = useMemo(() => new GhostController(), [])
  const smooth = useRef<{ points: THREE.Vector3[]; depth: number } | null>(null)
  const label = useRef('')
  const frames = useRef(0)
  const updatesAt = useRef<{ t: number; n: number } | null>(null)

  const onPalmLen = useCallback((m: number) => { poseRef.current.palmLen = m }, [poseRef])

  useFrame(() => {
    const pose = poseRef.current
    const f = store.frame
    if (!f) {
      pose.holo = null
      smooth.current = null
    } else {
      const hw = handToWorld(f.landmarks, f.handedness, VIDEO_ASPECT, size.width / size.height, pose.palmLen)
      // 떨림 거르기: 점은 위치 평활, 깊이는 더 느리게
      if (!smooth.current) {
        smooth.current = { points: hw.points.map((p) => p.clone()), depth: hw.points[0].z }
      } else {
        const s = smooth.current
        s.depth += (hw.points[0].z - s.depth) * DEPTH_SMOOTHING
        const dz = s.depth - hw.points[0].z
        hw.points.forEach((p, i) => s.points[i].lerp(p.clone().setZ(p.z + dz), POSITION_SMOOTHING))
      }
      const s = smooth.current
      pose.holo = { points: s.points, basis: basisFromPoints(s.points, f.handedness) }
      pose.raw = store.raw
      pose.ghost = ctrl.update(
        performance.now(), mode, store.committed, store.raw, store.committedScissors ?? store.rawScissors,
        handFlex(f),
      )
      if (LOOK_POSE) pose.ghost = lookPose(LOOK_POSE)
    }
    // 화면 글자: 귀신 손 동작·내 손 모양이 바뀔 때만 React에 알린다
    const key = `${pose.ghost?.action ?? '-'}|${pose.raw}`
    if (key !== label.current) {
      label.current = key
      onLabel(pose.ghost?.action ?? '-', pose.raw)
    }
    frames.current++
    const now = performance.now()
    updatesAt.current ??= { t: now, n: store.updates }
    const dt = now - updatesAt.current.t
    if (dt >= 1000) {
      onTick({
        fps: Math.round((frames.current * 1000) / dt),
        trackHz: Math.round(((store.updates - updatesAt.current.n) * 1000) / dt),
        dpr: gl.getPixelRatio(), width: size.width, height: size.height,
      })
      frames.current = 0
      updatesAt.current = { t: now, n: store.updates }
    }
  })

  return (
    <>
      <color attach="background" args={['#050607']} />
      <fog attach="fog" args={['#050607', 1.3, 2.8]} />
      {/* 귀신 손: 천장 형광등처럼 위·앞에서 중성 빛(기준 그림의 상아빛 피부가 푸르게 뜨지 않게), 뒤에서 차가운 가장자리 빛 */}
      <ambientLight intensity={0.22} color="#cfcbc2" />
      <directionalLight position={[0.2, 1.0, 1.2]} intensity={2.8} color="#f4f0e8" />
      <pointLight position={[-0.25, 0.3, -0.55]} intensity={1.2} color="#9cc0d4" distance={1.5} />
      {/* 유리: 흐림·색조·비침 */}
      <Glass />
      <lineSegments position={[0, 0, GLASS_Z]}>
        <edgesGeometry args={[new THREE.PlaneGeometry(1.4, 0.9)]} />
        <lineBasicMaterial color="#2c3a40" />
      </lineSegments>
      {/* 유리 너머 방 바닥(깊이 단서) */}
      <gridHelper args={[1.4, 14, '#1a2226', '#11171a']} position={[0, -0.45, -0.7]} />
      <Suspense fallback={null}>
        <GhostHand pose={poseRef} onPalmLen={onPalmLen} />
      </Suspense>
      {SHOW_HOLO && <HologramHand pose={poseRef} />}
    </>
  )
}

/** 판정 근거 한 장(디버그 표시). 100ms마다 HandStore에서 복사한다 */
interface Debug {
  detail: ClassifyDetail | null
  raw: Gesture
  rawScissors: ScissorsKind | null
  candidate: Gesture
  heldMs: number
  handScore?: number
  engine?: EngineGesture | null
  lostPct: number
  onWorld: boolean
}

const SUM_BAR_MAX = 240

function DebugPanel({ d, engine }: { d: Debug; engine: Engine }) {
  const kind = d.rawScissors === 'thumb-index' ? '(엄지·검지)' : d.rawScissors === 'index-middle' ? '(검지·중지)' : ''
  return (
    <div style={{ position: 'absolute', top: 16, right: 16, width: 300, fontSize: 13, lineHeight: 1.6, background: 'rgba(0,0,0,0.6)', padding: '10px 14px', borderRadius: 6 }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>판정 근거</div>
      <div>규칙 판정: <b style={{ color: GESTURE_COLOR[d.raw] }}>{LABEL[d.raw]}{kind}</b></div>
      <div>후보: <b>{LABEL[d.candidate]}</b> {Math.min(d.heldMs, 9999).toFixed(0)}ms / 확정 {GESTURE_DEBOUNCE_MS}ms</div>
      <div style={{ marginTop: 6, opacity: 0.8 }}>손가락 굽힘 합(도, {d.onWorld ? '실제 3D 좌표' : '영상 좌표'}) · 선 = 펴짐 기준 {EXTENDED_SUM_DEG}</div>
      {LONG_FINGERS.map((f) => {
        const v = d.detail?.sums[f] ?? 0
        const ext = d.detail?.extended[f]
        return (
          <div key={f} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ width: 30 }}>{FINGER_LABEL[f]}</span>
            <span style={{ position: 'relative', flex: 1, height: 8, background: '#1d2428' }}>
              <span style={{ position: 'absolute', inset: 0, width: `${Math.min(100, (v / SUM_BAR_MAX) * 100)}%`, background: ext ? GESTURE_COLOR.paper : GESTURE_COLOR.rock }} />
              <span style={{ position: 'absolute', top: -2, bottom: -2, left: `${(EXTENDED_SUM_DEG / SUM_BAR_MAX) * 100}%`, width: 2, background: '#fff' }} />
            </span>
            <span style={{ width: 34, textAlign: 'right' }}>{d.detail ? v.toFixed(0) : '—'}</span>
            <span style={{ width: 30 }}>{d.detail ? (ext ? '펴짐' : '굽힘') : ''}</span>
          </div>
        )
      })}
      <div>엄지 굽힘: {d.detail ? d.detail.thumbBend.toFixed(0) : '—'}도 (펴짐 기준 {THUMB_STRAIGHT_DEG} 미만)</div>
      <div style={{ marginTop: 6 }}>
        Gesture Recognizer: <b>{engine !== 'gesture' ? '꺼짐' : d.engine ? `${d.engine.name} ${(d.engine.score * 100).toFixed(0)}%` : '—'}</b>
      </div>
      <div>손 신뢰도: {d.handScore === undefined ? '—' : `${(d.handScore * 100).toFixed(0)}%`} · 최근 1초 놓침 {d.lostPct.toFixed(0)}%</div>
    </div>
  )
}

export function SpikeApp() {
  const store = useMemo(() => new HandStore(), [])
  const fake = useMemo(() => {
    const f = new FakeHand()
    const g = (params.get('gesture') as Gesture) || 'paper'
    f.set(g, -1000, (params.get('kind') as ScissorsKind) || 'index-middle')
    f.moving = params.get('still') !== '1'
    return f
  }, [])
  const pose = useRef<SharedPose>({ holo: null, ghost: null, raw: 'none', palmLen: DEFAULT_PALM_LEN_M })
  const videoRef = useRef<HTMLVideoElement>(null)
  const [source, setSource] = useState<Source>((params.get('source') as Source) || 'fake')
  const engine: Engine = params.get('engine') === 'gesture' ? 'gesture' : 'hands'
  const [mode, setMode] = useState<Mode>((params.get('mode') as Mode) || 'round')
  const [replay, setReplay] = useState<RecordedClip | null>(null)
  const [status, setStatus] = useState('')
  const [committed, setCommitted] = useState<Gesture>('none')
  const [stats, setStats] = useState<Stats>({ fps: 0, trackHz: 0, dpr: 0, width: 0, height: 0 })
  const [action, setAction] = useState('-')
  const [raw, setRaw] = useState<Gesture>('none')
  const [debug, setDebug] = useState<Debug>({ detail: null, raw: 'none', rawScissors: null, candidate: 'none', heldMs: 0, lostPct: 0, onWorld: false })
  const recorder = useRef<ClipRecorder | null>(null)
  const [rec, setRec] = useState<{ elapsedMs: number; step: number | null; finished: boolean; frames: number } | null>(null)
  const [saved, setSaved] = useState<{ where: string; ok: boolean } | 'saving' | null>(null)

  const syncRec = useCallback(() => {
    const r = recorder.current
    setRec(r ? { elapsedMs: r.elapsedMs, step: r.step, finished: r.finished, frames: r.frameCount } : null)
  }, [])

  /** R·버튼: 녹화 시작, 한 번 더 누르면 끝내고 dev 서버에 저장 */
  const toggleRecord = useCallback(async () => {
    const r = recorder.current
    if (!r) {
      recorder.current = new ClipRecorder(store, { engine: source === 'webcam' ? engine : source, aspect: VIDEO_ASPECT, hz: HAND_TRACKING_HZ })
      setSaved(null)
      syncRec()
      return
    }
    recorder.current = null
    syncRec()
    setSaved('saving')
    setSaved(await saveClip(r.stop()))
  }, [store, source, engine, syncRec])

  /** Space·버튼(녹화 중): 안내 순서의 다음 자세 */
  const nextStep = useCallback(() => {
    recorder.current?.next()
    syncRec()
  }, [syncRec])

  useEffect(() => {
    if (!rec) return
    const id = window.setInterval(syncRec, 200)
    return () => window.clearInterval(id)
  }, [rec, syncRec])

  // 판정 근거: 100ms마다 복사(렌더 루프와 따로)
  useEffect(() => {
    const window1s: { u: number; l: number }[] = []
    const id = window.setInterval(() => {
      window1s.push({ u: store.updates, l: store.lost })
      if (window1s.length > 10) window1s.shift()
      const a = window1s[0]
      const du = store.updates - a.u
      const f = store.frame
      setDebug({
        detail: store.detail, raw: store.raw, rawScissors: store.rawScissors,
        candidate: store.debounce.candidate, heldMs: performance.now() - store.debounce.candidateSince,
        handScore: f?.handScore, engine: f?.engine, lostPct: du ? ((store.lost - a.l) / du) * 100 : 0, onWorld: store.judgedOnWorld,
      })
    }, 100)
    return () => window.clearInterval(id)
  }, [store])

  useHandInput({
    source, engine, store, fake, replay, videoRef,
    onCommit: (g) => setCommitted(g),
    onStatus: setStatus,
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const now = performance.now()
      if (e.key === '1') fake.set('paper', now)
      if (e.key === '2') fake.set('rock', now)
      if (e.key === '3') fake.set('scissors', now, 'index-middle')
      if (e.key === '4') fake.set('scissors', now, 'thumb-index')
      if (e.key === 'm' || e.key === 'M') setMode((m) => (m === 'idle' ? 'round' : 'idle'))
      if (e.key === ' ') {
        e.preventDefault()
        if (recorder.current) nextStep()
        else fake.moving = !fake.moving
      }
      if ((e.key === 'r' || e.key === 'R') && !e.repeat) toggleRecord()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fake, nextStep, toggleRecord])

  useEffect(() => {
    window.__spike = {
      setGesture: (g, k) => fake.set(g, performance.now(), k),
      setMode,
      setMoving: (b) => { fake.moving = b },
      stats,
      action: () => action,
    }
  }, [fake, stats, action])

  const onFile = async (file: File) => {
    setReplay(JSON.parse(await file.text()) as RecordedClip)
    setSource('replay')
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#050607', color: '#cfd8dc', fontFamily: 'system-ui, sans-serif' }}>
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [...VIEW.pos], fov: CAMERA_FOV_DEG, near: 0.01, far: 5, zoom: ZOOM }}
        onCreated={({ camera }) => camera.lookAt(new THREE.Vector3(...VIEW.target))}
        gl={{ antialias: true }}
      >
        <Scene store={store} mode={mode} pose={pose} onTick={setStats} onLabel={(a, r) => { setAction(a); setRaw(r) }} />
      </Canvas>
      <video ref={videoRef} playsInline muted style={{ display: 'none' }} />
      <div style={{ position: 'absolute', top: 16, left: 16, fontSize: 14, lineHeight: 1.7, background: 'rgba(0,0,0,0.55)', padding: '10px 14px', borderRadius: 6 }}>
        <div>입력: <b>{status}</b> · 장면: <b>{mode === 'round' ? '판' : '대기'}</b> (M)</div>
        <div>
          내 손: <b style={{ color: GESTURE_COLOR[raw] }}>{LABEL[raw]}</b> · 확정(300ms): <b>{LABEL[committed]}</b>
          {' '}· 귀신 손: <b>{ACTION_LABEL[action as keyof typeof ACTION_LABEL] ?? action}</b>
        </div>
        <div style={{ opacity: 0.75 }}>
          {stats.fps} fps · 손 인식 {stats.trackHz} Hz · 화면 {stats.width}×{stats.height} @ 배율 {stats.dpr}
        </div>
        <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button onClick={() => setSource('fake')}>가짜 손</button>
          <button onClick={() => setSource('webcam')}>웹캠</button>
          <label style={{ cursor: 'pointer', border: '1px solid #556', padding: '0 6px' }}>
            녹화 재생 <input type="file" accept="application/json" style={{ display: 'none' }} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
        </div>
        <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
          {/* 누른 버튼이 포커스를 가져가면 Space가 버튼을 또 누른다 → 포커스를 안 준다 */}
          <button onMouseDown={(e) => e.preventDefault()} onClick={toggleRecord} style={{ fontSize: 15, padding: '4px 10px' }}>
            {rec ? '■ 녹화 끝·저장 (R)' : '● 녹화 시작 (R)'}
          </button>
          {rec && <button onMouseDown={(e) => e.preventDefault()} onClick={nextStep} style={{ fontSize: 15, padding: '4px 10px' }}>다음 자세 (Space)</button>}
        </div>
        <div style={{ opacity: 0.6, fontSize: 12 }}>가짜 손 키: 1 보 · 2 바위 · 3 가위 · 4 엄지 가위 · Space 멈춤</div>
      </div>
      <DebugPanel d={debug} engine={engine} />
      {(rec || saved) && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 16, textAlign: 'center', pointerEvents: 'none' }}>
          <div style={{ display: 'inline-block', background: 'rgba(0,0,0,0.75)', padding: '12px 28px', borderRadius: 8, maxWidth: 1100 }}>
            {rec ? (
              <>
                <div style={{ fontSize: 30, fontWeight: 700, color: '#ff5f5f' }}>● 녹화 중 {Math.floor(rec.elapsedMs / 1000)}초</div>
                <div style={{ fontSize: 14, opacity: 0.75 }}>끝내고 저장: R 또는 '녹화 끝·저장' · 기록 {rec.frames}프레임</div>
              </>
            ) : saved === 'saving' ? (
              <div style={{ fontSize: 26, fontWeight: 700 }}>저장 중…</div>
            ) : saved && (
              <>
                <div style={{ fontSize: 26, fontWeight: 700, color: saved.ok ? '#7dff9a' : '#ffb347' }}>{saved.ok ? '저장됨' : '저장 문제'}</div>
                <div style={{ fontSize: 16, wordBreak: 'break-all' }}>{saved.where}</div>
              </>
            )}
          </div>
        </div>
      )}
      {rec && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', pointerEvents: 'none' }}>
          <div style={{ display: 'inline-block', background: 'rgba(0,0,0,0.75)', padding: '14px 28px', borderRadius: 8 }}>
            {rec.step === null ? (
              <div style={{ fontSize: 26, fontWeight: 700 }}>
                {rec.finished ? '다 했어요 — R로 끝내고 저장' : `Space를 누르고 첫 자세: ${RECORD_STEPS[0].say}`}
              </div>
            ) : (
              <>
                <div style={{ fontSize: 14, opacity: 0.75 }}>자세 {rec.step + 1}/{RECORD_STEPS.length} · 몇 초 유지한 뒤 Space로 다음</div>
                <div style={{ fontSize: 32, fontWeight: 700, color: GESTURE_COLOR[RECORD_STEPS[rec.step].gesture] }}>{RECORD_STEPS[rec.step].say}</div>
                <div style={{ fontSize: 14, opacity: 0.6 }}>다음: {RECORD_STEPS[rec.step + 1]?.say ?? '끝'}</div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
