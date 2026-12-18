// 손 입력 (YEO-2701 스파이크): 웹캠(Gesture Recognizer 또는 구 MediaPipe Hands) · 가짜 손 · 녹화 재생.
// 매 프레임 값은 React 상태가 아니라 HandStore에 쓰고, 3D 쪽 useFrame이 읽는다.
// 바깥으로 알리는 콜백은 cbRef 패턴(옛 useHandTracking)으로 최신 함수를 ref에 담아 둔다 —
// 콜백이 바뀌어도 카메라·인식기가 다시 시작되지 않는다.
import { useEffect, useRef } from 'react'
import {
  CLASSIFY_ON_WORLD, GESTURE_DEBOUNCE_MS, GESTURE_RECOGNIZER_MODEL_URL, HAND_TRACKING_HZ, HANDEDNESS_LABEL_IS_MIRRORED,
  MIN_DETECTION_CONFIDENCE, MIN_TRACKING_CONFIDENCE, TASKS_VISION_WASM_URL,
} from './config'
import { FakeHand } from './fakeHand'
import { classifyDetail, flexAngles, type ClassifyDetail, type FlexAngles, type Gesture, type Handedness, type Landmark, type PointSet, type ScissorsKind } from './landmarks'
import type { RecordedClip } from './recording'

export const VIDEO_ASPECT = 640 / 480

/** 인식기가 직접 낸 손 모양(공식 Gesture Recognizer만): Closed_Fist·Open_Palm·Victory·None 등 */
export interface EngineGesture { name: string; score: number }

/** 판정·귀신 손 구동에 쓸 점: 실제 3D 좌표가 있으면 그것(가로세로 같은 척도라 aspect 1) */
/**
 * 판정에 쓸 점: 기본은 영상 좌표. CLASSIFY_ON_WORLD면 긴 손가락만 실제 3D 좌표(가로세로 같은 척도라 aspect 1).
 * 엄지는 늘 영상 좌표 — 실제 3D의 엄지 점은 흔들려 곧은 엄지도 15~30도 굽어 나왔다(연희 녹화 2026-12-18).
 */
export function judgePoints(f: HandFrame): { fingers: PointSet; thumb: PointSet; world: boolean } {
  const image = { lms: f.landmarks, aspect: VIDEO_ASPECT }
  return CLASSIFY_ON_WORLD && f.world ? { fingers: { lms: f.world, aspect: 1 }, thumb: image, world: true } : { fingers: image, thumb: image, world: false }
}

export function handFlex(f: HandFrame): FlexAngles {
  const { fingers } = judgePoints(f)
  return flexAngles(fingers.lms, fingers.aspect)
}

export interface HandFrame {
  landmarks: Landmark[]
  handedness: Handedness
  t: number
  /** 손목 기준 실제 3D 좌표(미터). 웹캠·녹화에만 있다 */
  world?: Landmark[]
  /** 왼손·오른손 판정 신뢰도(0~1) — 손 인식 자체의 확신 정도로 본다 */
  handScore?: number
  engine?: EngineGesture | null
}

/**
 * 같은 모양이 GESTURE_DEBOUNCE_MS 이어져야 확정(PRD §12.3). 녹화 평가에서도 같은 것을 쓴다.
 * 가위 두 종류는 서로 다른 모양으로 본다(검지·중지 → 엄지·검지도 새로 확정).
 */
export class Debouncer {
  committed: Gesture = 'none'
  committedScissors: ScissorsKind | null = null
  candidate: Gesture = 'none'
  candidateScissors: ScissorsKind | null = null
  candidateSince = 0

  /** 확정이 바뀌면 true */
  push(g: Gesture, k: ScissorsKind | null, t: number): boolean {
    if (g !== this.candidate || k !== this.candidateScissors) {
      this.candidate = g
      this.candidateScissors = k
      this.candidateSince = t
    }
    const changed = g !== this.committed || k !== this.committedScissors
    if (g !== 'none' && changed && t - this.candidateSince >= GESTURE_DEBOUNCE_MS) {
      this.committed = g
      this.committedScissors = k
      return true
    }
    return false
  }
}

/** 프레임마다 바뀌는 값. 렌더 루프와 디버그 표시가 직접 읽는다 */
export class HandStore {
  frame: HandFrame | null = null
  raw: Gesture = 'none'
  rawScissors: ScissorsKind | null = null
  detail: ClassifyDetail | null = null
  /** 마지막 판정이 실제 3D 좌표로 됐나 */
  judgedOnWorld = false
  readonly debounce = new Debouncer()
  /** 인식 갱신 횟수(측정용) */
  updates = 0
  /** 손을 놓친 갱신 횟수 */
  lost = 0
  /** 녹화가 갱신마다 받는다 */
  onPush: ((f: HandFrame | null) => void) | null = null

  get committed() { return this.debounce.committed }
  get committedScissors() { return this.debounce.committedScissors }

  push(f: HandFrame | null, onCommit: (g: Gesture, k: ScissorsKind | null) => void) {
    this.updates++
    this.frame = f
    this.onPush?.(f)
    if (!f) {
      this.lost++
      this.raw = 'none'
      this.rawScissors = null
      this.detail = null
      this.debounce.push('none', null, performance.now())
      return
    }
    const j = judgePoints(f)
    this.judgedOnWorld = j.world
    this.detail = classifyDetail(j.fingers, j.thumb)
    this.raw = this.detail.gesture
    this.rawScissors = this.detail.scissors
    if (this.debounce.push(this.raw, this.rawScissors, f.t)) onCommit(this.raw, this.rawScissors)
  }
}

export type Source = 'fake' | 'webcam' | 'replay'
export type Engine = 'gesture' | 'hands'

interface Options {
  source: Source
  engine: Engine
  store: HandStore
  fake: FakeHand
  replay?: RecordedClip | null
  videoRef: React.RefObject<HTMLVideoElement | null>
  onCommit: (g: Gesture, k: ScissorsKind | null) => void
  onStatus: (s: string) => void
}

const PERIOD_MS = 1000 / HAND_TRACKING_HZ

/** 인식기 라벨은 셀카(좌우 반전) 기준이다. 웹캠 원본을 넣으므로 뒤집는다 */
const toHandedness = (label: string | undefined): Handedness => {
  const l: Handedness = label === 'Right' ? 'right' : 'left'
  return HANDEDNESS_LABEL_IS_MIRRORED ? (l === 'right' ? 'left' : 'right') : l
}

interface Detector {
  /** 영상 한 장을 넣고 손 하나(없으면 null)를 돌려준다 */
  detect: (video: HTMLVideoElement, now: number) => Promise<Omit<HandFrame, 't'> | null>
  close: () => void
}

async function createGestureRecognizer(): Promise<Detector> {
  const { FilesetResolver, GestureRecognizer } = await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks(TASKS_VISION_WASM_URL)
  const gr = await GestureRecognizer.createFromOptions(files, {
    baseOptions: { modelAssetPath: GESTURE_RECOGNIZER_MODEL_URL, delegate: 'GPU' },
    runningMode: 'VIDEO',
    numHands: 1,
    minHandDetectionConfidence: MIN_DETECTION_CONFIDENCE,
    minHandPresenceConfidence: MIN_TRACKING_CONFIDENCE,
    minTrackingConfidence: MIN_TRACKING_CONFIDENCE,
  })
  return {
    detect: async (video, now) => {
      const r = gr.recognizeForVideo(video, now)
      const lms = r.landmarks[0]
      if (!lms) return null
      const hand = r.handedness[0]?.[0]
      const g = r.gestures[0]?.[0]
      return {
        landmarks: lms.map(({ x, y, z }) => ({ x, y, z })),
        world: r.worldLandmarks[0]?.map(({ x, y, z }) => ({ x, y, z })),
        handedness: toHandedness(hand?.categoryName),
        handScore: hand?.score,
        engine: g ? { name: g.categoryName, score: g.score } : null,
      }
    },
    close: () => gr.close(),
  }
}

type HandsResult = {
  multiHandLandmarks?: Landmark[][]
  multiHandWorldLandmarks?: Landmark[][]
  multiHandedness?: { label: string; score: number }[]
}

type HandsCtor = typeof import('@mediapipe/hands').Hands

async function createLegacyHands(): Promise<Detector> {
  // hands.js는 모듈이 아니라 전역에 Hands를 다는 옛 스크립트다. Vite의 변환 결과에 따라
  // 이름 있는 내보내기·default·전역 중 한 곳에만 생긴다(dev에서 'Hands is not a constructor'로 멈췄다)
  const mod = (await import('@mediapipe/hands')) as unknown as { Hands?: HandsCtor; default?: { Hands?: HandsCtor } }
  const Hands = mod.Hands ?? mod.default?.Hands ?? (window as unknown as { Hands?: HandsCtor }).Hands
  if (typeof Hands !== 'function') throw new Error('@mediapipe/hands를 불러오지 못했다')
  const h = new Hands({ locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` })
  h.setOptions({
    maxNumHands: 1, modelComplexity: 1,
    minDetectionConfidence: MIN_DETECTION_CONFIDENCE, minTrackingConfidence: MIN_TRACKING_CONFIDENCE,
  })
  let last: HandsResult = {}
  h.onResults((r: HandsResult) => { last = r })
  return {
    detect: async (video) => {
      await h.send({ image: video })
      const lms = last.multiHandLandmarks?.[0]
      if (!lms) return null
      const hand = last.multiHandedness?.[0]
      return {
        landmarks: lms,
        world: last.multiHandWorldLandmarks?.[0],
        handedness: toHandedness(hand?.label),
        handScore: hand?.score,
        engine: null,
      }
    },
    close: () => h.close(),
  }
}

export function useHandInput({ source, engine, store, fake, replay, videoRef, onCommit, onStatus }: Options) {
  const cbRef = useRef({ onCommit, onStatus })
  useEffect(() => {
    cbRef.current = { onCommit, onStatus }
  })

  useEffect(() => {
    let stopped = false
    const commit = (g: Gesture, k: ScissorsKind | null) => cbRef.current.onCommit(g, k)

    if (source === 'fake' || source === 'replay') {
      // 가짜·재생 입력도 웹캠과 같은 빈도로 넣는다
      const start = performance.now()
      const id = window.setInterval(() => {
        const now = performance.now()
        if (source === 'fake') {
          const f = fake.frame(now, VIDEO_ASPECT)
          store.push({ ...f, t: now }, commit)
        } else if (replay && replay.frames.length) {
          const dur = replay.frames[replay.frames.length - 1].t
          const t = (now - start) % (dur || 1)
          const fr = replay.frames.find((x) => x.t >= t) ?? replay.frames[0]
          store.push(fr.landmarks ? { ...fr, landmarks: fr.landmarks, t: now } : null, commit)
        }
      }, PERIOD_MS)
      cbRef.current.onStatus(source === 'fake' ? '가짜 손' : '녹화 재생')
      return () => window.clearInterval(id)
    }

    // 웹캠: 초당 HAND_TRACKING_HZ번만 인식기에 보낸다(3D와 GPU를 나눠 쓴다)
    let detector: Detector | null = null
    let stream: MediaStream | null = null
    let raf = 0
    let last = 0
    let busy = false
    async function init() {
      try {
        cbRef.current.onStatus('웹캠 여는 중')
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
        const video = videoRef.current
        if (!video || stopped) return
        video.srcObject = stream
        await video.play()
        cbRef.current.onStatus('인식기 불러오는 중')
        const d = engine === 'gesture' ? await createGestureRecognizer() : await createLegacyHands()
        if (stopped) return d.close()
        detector = d
        cbRef.current.onStatus(`웹캠 · ${engine === 'gesture' ? 'Gesture Recognizer' : '구 Hands'}`)
        const loop = async (now: number) => {
          if (stopped) return
          raf = requestAnimationFrame(loop)
          if (busy || now - last < PERIOD_MS || !detector) return
          last = now
          busy = true
          try {
            const r = await detector.detect(video, now)
            if (!stopped) store.push(r ? { ...r, t: performance.now() } : null, commit)
          } finally {
            busy = false
          }
        }
        raf = requestAnimationFrame(loop)
      } catch (e) {
        cbRef.current.onStatus(`웹캠 실패: ${(e as Error).message}`)
      }
    }
    init()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      detector?.close()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [source, engine, store, fake, replay, videoRef])
}
