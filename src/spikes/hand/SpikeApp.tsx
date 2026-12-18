// 손 스파이크 화면 (YEO-2701). 시험 코드 — 앱에 그대로 넣지 않는다.
// 열기: npm run dev 뒤 /spike-hand.html  (웹캠: ?source=webcam)
// 키: 1 보 · 2 바위 · 3 가위(검지+중지) · 4 가위(엄지+검지) · M 대기/판 · Space 가짜 손 멈춤 · R 웹캠 10초 녹화
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { CAMERA_FOV_DEG, CAMERA_Z, DEFAULT_PALM_LEN_M, DEPTH_SMOOTHING, GESTURE_COLOR, GLASS_Z, POSITION_SMOOTHING } from './config'
import { FakeHand } from './fakeHand'
import { GhostController, type GhostOutput, type Mode } from './ghostRule'
import { GhostHand } from './GhostHand'
import { HologramHand } from './HologramHand'
import { HandStore, startRecording, useHandInput, VIDEO_ASPECT, type RecordedClip, type Source } from './handInput'
import { basisFromPoints, handToWorld, type HandWorld } from './handSpace'
import { flexAngles, type Gesture, type ScissorsKind } from './landmarks'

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
        flexAngles(f.landmarks, VIDEO_ASPECT),
      )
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
      {/* 귀신 손: 핏기 없는 창백한 손이 어둠 속에서 읽히도록 앞에서 차가운 빛, 뒤에서 가장자리 빛 */}
      <ambientLight intensity={0.35} color="#c9d6dd" />
      <directionalLight position={[0.25, 0.6, 1.5]} intensity={2.6} color="#e8eef2" />
      <pointLight position={[-0.25, 0.3, -0.55]} intensity={1.2} color="#9cc0d4" distance={1.5} />
      {/* 유리 */}
      <mesh position={[0, 0, GLASS_Z]}>
        <planeGeometry args={[1.4, 0.9]} />
        <meshStandardMaterial color="#9fc2cf" transparent opacity={0.07} metalness={0.6} roughness={0.15} depthWrite={false} />
      </mesh>
      <lineSegments position={[0, 0, GLASS_Z]}>
        <edgesGeometry args={[new THREE.PlaneGeometry(1.4, 0.9)]} />
        <lineBasicMaterial color="#2c3a40" />
      </lineSegments>
      {/* 유리 너머 방 바닥(깊이 단서) */}
      <gridHelper args={[1.4, 14, '#1a2226', '#11171a']} position={[0, -0.45, -0.7]} />
      <Suspense fallback={null}>
        <GhostHand pose={poseRef} onPalmLen={onPalmLen} />
      </Suspense>
      <HologramHand pose={poseRef} />
    </>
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
  const [mode, setMode] = useState<Mode>((params.get('mode') as Mode) || 'round')
  const [replay, setReplay] = useState<RecordedClip | null>(null)
  const [status, setStatus] = useState('')
  const [committed, setCommitted] = useState<Gesture>('none')
  const [stats, setStats] = useState<Stats>({ fps: 0, trackHz: 0, dpr: 0, width: 0, height: 0 })
  const [action, setAction] = useState('-')
  const [raw, setRaw] = useState<Gesture>('none')

  useHandInput({
    source, store, fake, replay, videoRef,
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
      if (e.key === ' ') fake.moving = !fake.moving
      if ((e.key === 'r' || e.key === 'R') && source === 'webcam') {
        setStatus('녹화 중 10초')
        startRecording(store, 10, (clip) => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(clip)], { type: 'application/json' }))
          a.download = `hand-clip-${Date.now()}.json`
          a.click()
          setStatus('녹화 저장됨')
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fake, source, store])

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
        camera={{ position: [0, 0, CAMERA_Z], fov: CAMERA_FOV_DEG, near: 0.01, far: 5 }}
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
        <div style={{ opacity: 0.6, fontSize: 12 }}>가짜 손 키: 1 보 · 2 바위 · 3 가위 · 4 엄지 가위 · Space 멈춤 · 웹캠에서 R = 10초 녹화</div>
      </div>
    </div>
  )
}
