// 손 입력 (YEO-2701 스파이크): 웹캠(MediaPipe Hands) · 가짜 손 · 녹화 재생.
// 매 프레임 값은 React 상태가 아니라 HandStore에 쓰고, 3D 쪽 useFrame이 읽는다.
// 바깥으로 알리는 콜백은 cbRef 패턴(옛 useHandTracking)으로 최신 함수를 ref에 담아 둔다 —
// 콜백이 바뀌어도 카메라·인식기가 다시 시작되지 않는다.
import { useEffect, useRef } from 'react'
import { GESTURE_DEBOUNCE_MS, HAND_TRACKING_HZ, HANDEDNESS_LABEL_IS_MIRRORED } from './config'
import { FakeHand } from './fakeHand'
import { classify, type Gesture, type Handedness, type Landmark, type ScissorsKind } from './landmarks'

export const VIDEO_ASPECT = 640 / 480

export interface HandFrame {
  landmarks: Landmark[]
  handedness: Handedness
  t: number
}

/** 프레임마다 바뀌는 값. 렌더 루프가 직접 읽는다 */
export class HandStore {
  frame: HandFrame | null = null
  raw: Gesture = 'none'
  rawScissors: ScissorsKind | null = null
  /** 디바운스를 지난 손 모양 */
  committed: Gesture = 'none'
  committedScissors: ScissorsKind | null = null
  private candidate: Gesture = 'none'
  private candidateSince = 0
  /** 인식 갱신 횟수(측정용) */
  updates = 0

  push(f: HandFrame | null, onCommit: (g: Gesture, k: ScissorsKind | null) => void) {
    this.updates++
    this.frame = f
    if (!f) {
      this.raw = 'none'
      this.candidate = 'none'
      return
    }
    const { gesture, scissors } = classify(f.landmarks, VIDEO_ASPECT)
    this.raw = gesture
    this.rawScissors = scissors
    if (gesture !== this.candidate) {
      this.candidate = gesture
      this.candidateSince = f.t
    }
    // 디바운스: 같은 모양이 GESTURE_DEBOUNCE_MS 이어져야 확정(PRD §12.3)
    if (gesture !== 'none' && gesture !== this.committed && f.t - this.candidateSince >= GESTURE_DEBOUNCE_MS) {
      this.committed = gesture
      this.committedScissors = scissors
      onCommit(gesture, scissors)
    }
  }
}

export type Source = 'fake' | 'webcam' | 'replay'

export interface RecordedClip {
  aspect: number
  frames: { t: number; landmarks: Landmark[]; handedness: Handedness }[]
}

interface Options {
  source: Source
  store: HandStore
  fake: FakeHand
  replay?: RecordedClip | null
  videoRef: React.RefObject<HTMLVideoElement | null>
  onCommit: (g: Gesture, k: ScissorsKind | null) => void
  onStatus: (s: string) => void
}

const PERIOD_MS = 1000 / HAND_TRACKING_HZ

export function useHandInput({ source, store, fake, replay, videoRef, onCommit, onStatus }: Options) {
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
          store.push({ landmarks: fr.landmarks, handedness: fr.handedness, t: now }, commit)
        }
      }, PERIOD_MS)
      cbRef.current.onStatus(source === 'fake' ? '가짜 손' : '녹화 재생')
      return () => window.clearInterval(id)
    }

    // 웹캠: 구 @mediapipe/hands(이미 의존성에 있음). 초당 HAND_TRACKING_HZ번만 보낸다.
    let hands: { send: (i: { image: HTMLVideoElement }) => Promise<void>; close: () => void } | null = null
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
        const { Hands } = await import('@mediapipe/hands')
        const h = new Hands({ locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` })
        h.setOptions({ maxNumHands: 1, modelComplexity: 1, minDetectionConfidence: 0.7, minTrackingConfidence: 0.5 })
        h.onResults((r: { multiHandLandmarks?: Landmark[][]; multiHandedness?: { label: string }[] }) => {
          const lms = r.multiHandLandmarks?.[0]
          if (!lms) return store.push(null, commit)
          const label = r.multiHandedness?.[0]?.label === 'Right' ? 'right' : 'left'
          const handedness: Handedness = HANDEDNESS_LABEL_IS_MIRRORED ? (label === 'right' ? 'left' : 'right') : label
          store.push({ landmarks: lms, handedness, t: performance.now() }, commit)
        })
        hands = h as unknown as typeof hands
        cbRef.current.onStatus('웹캠')
        const loop = async (now: number) => {
          if (stopped) return
          raf = requestAnimationFrame(loop)
          if (busy || now - last < PERIOD_MS || !hands) return
          last = now
          busy = true
          try {
            await hands.send({ image: video })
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
      hands?.close()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [source, store, fake, replay, videoRef])
}

/** 웹캠 손을 녹화해 JSON으로 내려받는다(연희 로컬 확인용, 녹화를 가짜 입력 대신 재생할 수 있다) */
export function startRecording(store: HandStore, seconds: number, done: (clip: RecordedClip) => void) {
  const frames: RecordedClip['frames'] = []
  const start = performance.now()
  let lastT = -1
  const id = window.setInterval(() => {
    const f = store.frame
    const t = performance.now() - start
    if (f && f.t !== lastT) {
      lastT = f.t
      frames.push({ t, landmarks: f.landmarks.map((l) => ({ x: l.x, y: l.y, z: l.z })), handedness: f.handedness })
    }
    if (t >= seconds * 1000) {
      window.clearInterval(id)
      done({ aspect: VIDEO_ASPECT, frames })
    }
  }, PERIOD_MS / 2)
}
