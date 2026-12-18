/* eslint-disable react-hooks/immutability --
   R3F는 useFrame에서 three 객체를 직접 바꾸는 것이 기본 방식이라 React 컴파일러 규칙과 맞지 않는다. 시험 코드(YEO-2702) */
// fps 측정 (3d-scene 규칙 11: DPR 2, 큰 창에서 잰다). rAF 간격이라 화면 주사율이 상한이다.
import { useEffect, useRef, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'

export interface PerfRow {
  copies: number
  fps: number
  p95ms: number
  calls: number
}

/** 칸 수마다 붙잡는 시간 */
const WARM_MS = 1200
const SAMPLE_MS = 5000
const DEFAULT_LIST = [0, 1, 2, 3, 4, 6]

let lastCalls = 0
let lastTris = 0

/** 매 프레임 draw call 수를 모으고, 안내판 fps 글자를 갱신한다 */
export function FpsMeter({ target }: { target: RefObject<HTMLSpanElement | null> }) {
  const { gl } = useThree()
  useEffect(() => {
    gl.info.autoReset = false
  }, [gl])
  const acc = useRef(0)
  const frames = useRef(0)
  useFrame((_, delta) => {
    lastCalls = gl.info.render.calls
    lastTris = gl.info.render.triangles
    gl.info.reset()
    acc.current += delta
    frames.current++
    if (acc.current >= 0.5) {
      const fps = (frames.current / acc.current).toFixed(0)
      if (target.current) target.current.textContent = `${fps} fps · ${lastCalls} calls · ${lastTris} tris`
      acc.current = 0
      frames.current = 0
    }
  }, 2)
  return null
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function sample(ms: number): Promise<number[]> {
  return new Promise((resolve) => {
    const deltas: number[] = []
    let prev = performance.now()
    const end = prev + ms
    const tick = (t: number) => {
      deltas.push(t - prev)
      prev = t
      if (t < end) requestAnimationFrame(tick)
      else resolve(deltas.slice(1))
    }
    requestAnimationFrame(tick)
  })
}

export async function measureCopies(setCopies: (n: number) => void, list = DEFAULT_LIST): Promise<PerfRow[]> {
  const rows: PerfRow[] = []
  for (const n of list) {
    setCopies(n)
    await wait(WARM_MS)
    const d = await sample(SAMPLE_MS)
    const total = d.reduce((a, b) => a + b, 0)
    const sorted = [...d].sort((a, b) => a - b)
    rows.push({
      copies: n,
      fps: (d.length / total) * 1000,
      p95ms: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
      calls: lastCalls,
    })
  }
  return rows
}
