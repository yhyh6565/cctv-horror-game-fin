/* eslint-disable react-hooks/immutability, react-refresh/only-export-components --
   R3F는 useFrame에서 three 객체를 직접 바꾸는 것이 기본 방식이라 React 컴파일러 규칙과 맞지 않는다. 시험 코드(YEO-2702) */
// YEO-2702 거울 스파이크 진입점. 앱에 넣지 않는 시험 코드다.
// 키: 0~4 문 단계 · [ ] 거울 속 칸 수 · P 후처리 · F 깜박임 · H 안내 · M fps 측정 · 마우스 = 손 자리
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Canvas, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { CORRIDOR_VIEW, FRONT_VIEW, PLAYER } from './dimensions'
import { FOG_FAR, FOG_NEAR, CEILING_LIGHT, MIRROR_COPIES_DEFAULT, MIRROR_COPIES_MAX, type DoorStage } from './tuning'
import { Elevator, LiveDriver, VIEW, makeLive, setStage, type Live } from './Scene'
import { Post } from './Post'
import { measureCopies, type PerfRow, FpsMeter } from './perf'

const params = new URLSearchParams(location.search)
const num = (k: string, d: number) => (params.has(k) ? Number(params.get(k)) : d)
const flag = (k: string, d: boolean) => (params.has(k) ? params.get(k) !== '0' : d)

const START = {
  stage: THREE.MathUtils.clamp(num('stage', 0), 0, 4) as DoorStage,
  copies: THREE.MathUtils.clamp(num('copies', MIRROR_COPIES_DEFAULT), 0, MIRROR_COPIES_MAX),
  post: flag('post', true),
  flicker: flag('flicker', true),
  hud: flag('hud', true),
  msaa: num('msaa', 4),
  /** 오른쪽 거울 너머 칸 수. 문 쪽 정면(view=front)에서만 기본으로 켠다 */
  right: num('right', params.get('view') === 'front' ? MIRROR_COPIES_DEFAULT : 0),
}

function CameraRig() {
  const { camera, scene } = useThree()
  useEffect(() => {
    if (VIEW === 'front' || VIEW === 'corridor') {
      // 기준 그림용 시점. front = 문 앞에서 뒷벽 쪽(양쪽 거울이 다 보임), corridor = 복도 끝에서 문 정면
      const cam = camera as THREE.PerspectiveCamera
      if (VIEW === 'front') {
        cam.position.set(...FRONT_VIEW.eye)
        cam.lookAt(...FRONT_VIEW.lookAt)
        cam.fov = FRONT_VIEW.fovDeg
      } else {
        cam.position.set(...CORRIDOR_VIEW.eye)
        cam.lookAt(...CORRIDOR_VIEW.lookAt)
        cam.fov = CORRIDOR_VIEW.fovDeg
        scene.fog = null
      }
      cam.updateProjectionMatrix()
      return
    }
    if (VIEW === 'top') {
      // 실제 방 + 거울 속 3칸이 다 들어오는 높이. 안개는 끈다
      const cx = -1.6 * 1.5
      camera.position.set(cx, 16, 0.01)
      camera.lookAt(cx, 0, 0)
      ;(camera as THREE.PerspectiveCamera).fov = 24
      ;(camera as THREE.PerspectiveCamera).far = 60
      ;(camera as THREE.PerspectiveCamera).updateProjectionMatrix()
      scene.fog = null
      return
    }
    camera.position.set(...PLAYER.eye)
    camera.lookAt(new THREE.Vector3(...PLAYER.lookAt))
  }, [camera, scene])
  return null
}

function GlInfo({ onInfo }: { onInfo: (s: string) => void }) {
  const { gl } = useThree()
  useEffect(() => {
    const ctx = gl.getContext()
    const ext = ctx.getExtension('WEBGL_debug_renderer_info')
    onInfo(ext ? String(ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown')
  }, [gl, onInfo])
  return null
}

declare global {
  interface Window {
    __mirror?: {
      ready: boolean
      gpu: string
      dpr: number
      setStage: (s: DoorStage) => void
      setCopies: (n: number) => void
      measure: (list?: number[]) => Promise<PerfRow[]>
    }
  }
}

function App() {
  const live = useMemo<Live>(() => makeLive(START.stage, START.flicker), [])
  const [stage, setStageUi] = useState<DoorStage>(START.stage)
  const [copies, setCopies] = useState(START.copies)
  const [post, setPost] = useState(START.post)
  const [hud, setHud] = useState(START.hud)
  const [flickerOn, setFlickerOn] = useState(START.flicker)
  const [gpu, setGpu] = useState('')
  const [perf, setPerf] = useState<PerfRow[] | null>(null)
  const [measuring, setMeasuring] = useState(false)
  const fpsEl = useRef<HTMLSpanElement>(null)

  const changeStage = useCallback(
    (s: DoorStage) => {
      setStage(live, s)
      setStageUi(s)
    },
    [live],
  )
  const runMeasure = useCallback(async (list?: number[]) => {
    setMeasuring(true)
    const rows = await measureCopies(setCopies, list)
    setMeasuring(false)
    setPerf(rows)
    return rows
  }, [])

  useEffect(() => {
    live.flickerOn = flickerOn
  }, [live, flickerOn])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '4') changeStage(Number(e.key) as DoorStage)
      else if (e.key === '[') setCopies((c) => Math.max(0, c - 1))
      else if (e.key === ']') setCopies((c) => Math.min(MIRROR_COPIES_MAX, c + 1))
      else if (e.key === 'p' || e.key === 'P') setPost((v) => !v)
      else if (e.key === 'f' || e.key === 'F') setFlickerOn((v) => !v)
      else if (e.key === 'h' || e.key === 'H') setHud((v) => !v)
      else if ((e.key === 'm' || e.key === 'M') && !measuring) void runMeasure()
    }
    const onMove = (e: PointerEvent) => {
      // 왼쪽을 보고 있으므로 화면 오른쪽 = -z
      const nx = e.clientX / innerWidth - 0.5
      const ny = e.clientY / innerHeight - 0.5
      live.hand.set(PLAYER.hand[0], PLAYER.hand[1] - ny * 2 * PLAYER.handRangeY, PLAYER.hand[2] - nx * 2 * PLAYER.handRangeZ)
    }
    addEventListener('keydown', onKey)
    addEventListener('pointermove', onMove)
    return () => {
      removeEventListener('keydown', onKey)
      removeEventListener('pointermove', onMove)
    }
  })

  useEffect(() => {
    window.__mirror = {
      ready: gpu !== '',
      gpu,
      dpr: devicePixelRatio,
      setStage: changeStage,
      setCopies,
      measure: runMeasure,
    }
  }, [gpu, changeStage, runMeasure])

  return (
    <>
      <Canvas
        dpr={[1, 2]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: PLAYER.fovDeg, near: 0.03, far: 40, position: [...PLAYER.eye] }}
        onCreated={({ scene }) => {
          scene.background = new THREE.Color('#000')
          scene.fog = new THREE.Fog('#000', FOG_NEAR, FOG_FAR)
        }}
      >
        <CameraRig />
        <GlInfo onInfo={setGpu} />
        <ambientLight intensity={CEILING_LIGHT.ambient} />
        <LiveDriver live={live} />
        <Elevator live={live} copies={copies} rightCopies={START.right} />
        <Post on={post} msaa={START.msaa} />
        <FpsMeter target={fpsEl} />
      </Canvas>
      {hud && (
        <div className="hud">
          <div>
            문 단계 <b>{stage}</b> · 거울 속 칸 <b>{copies}</b> · 후처리 {post ? '켬' : '끔'} · 깜박임 {flickerOn ? '켬' : '끔'} ·{' '}
            <span ref={fpsEl}>— fps</span>
          </div>
          <div className="dim">0~4 문 · [ ] 칸 수 · P 후처리 · F 깜박임 · H 안내 · M 측정 · 마우스 = 손 자리</div>
          <div className="dim">
            {gpu} · DPR {devicePixelRatio} · {innerWidth}×{innerHeight}
          </div>
          {measuring && <div>측정 중…</div>}
          {perf && (
            <table>
              <tbody>
                <tr>
                  <th>칸</th>
                  <th>평균 fps</th>
                  <th>p95 ms</th>
                  <th>draw calls</th>
                </tr>
                {perf.map((r) => (
                  <tr key={r.copies}>
                    <td>{r.copies}</td>
                    <td>{r.fps.toFixed(1)}</td>
                    <td>{r.p95ms.toFixed(1)}</td>
                    <td>{r.calls}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
