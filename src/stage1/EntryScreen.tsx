import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { HandFrame, HandStore } from '../spikes/hand/handInput'
import { CALIBRATION_GESTURES, type Calibration } from './cameraInput'

export type CameraStatus = 'permission' | 'model' | 'ready'

const CALIBRATION_HAND = { rock: '바위', paper: '보', scissors: '가위' } as const
const CALIBRATION_BONES = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10],
  [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
]
const WAIT_NOTICE_MS = 8000
const WAIT_RETRY_MS = 20000

const TRACKING_WIDTH = 400
const TRACKING_HEIGHT = 300
const TRACKING_PAD = 12

function HandPreview({ frame, confirmed }: { frame: HandFrame | null; confirmed: HandStore['confirmed'] }) {
  const points = frame?.landmarks.map(p => ({ x: (1 - p.x) * TRACKING_WIDTH, y: p.y * TRACKING_HEIGHT }))
  const label = !points ? '손이 보이지 않습니다' : confirmed === 'none' ? '손 모양을 읽는 중' : `${CALIBRATION_HAND[confirmed]} 인식`
  const bounds = points && {
    left: Math.max(1, Math.min(...points.map(p => p.x)) - TRACKING_PAD),
    right: Math.min(TRACKING_WIDTH - 1, Math.max(...points.map(p => p.x)) + TRACKING_PAD),
    top: Math.max(1, Math.min(...points.map(p => p.y)) - TRACKING_PAD),
    bottom: Math.min(TRACKING_HEIGHT - 1, Math.max(...points.map(p => p.y)) + TRACKING_PAD),
  }
  return <figure className="calibration-hand" data-tracked={!!points}>
    <svg viewBox={`0 0 ${TRACKING_WIDTH} ${TRACKING_HEIGHT}`} aria-hidden="true">
      {points && bounds ? <>
        <rect x={bounds.left} y={bounds.top} width={Math.max(0, bounds.right - bounds.left)} height={Math.max(0, bounds.bottom - bounds.top)} />
        {CALIBRATION_BONES.map(([a, b]) => <line key={`${a}-${b}`} x1={points[a].x} y1={points[a].y} x2={points[b].x} y2={points[b].y} />)}
        {points.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3.5" />)}
      </> : <rect className="calibration-target" x="119" y="45" width="162" height="204" />}
    </svg>
    <figcaption style={bounds ? {
      left: `${Math.min(77, bounds.left * 100 / TRACKING_WIDTH)}%`,
      top: `${Math.max(8, bounds.top * 100 / TRACKING_HEIGHT)}%`,
    } : undefined}>{label}</figcaption>
  </figure>
}

export function CalibrateView({ calibration, store, status, wait, readySpace, capture, restart, retry }: {
  calibration: Calibration; store: HandStore; status: CameraStatus; wait: number; readySpace: boolean
  capture: () => void; restart: () => void; retry: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => heading.current?.focus(), [])
  const ready = status === 'ready'
  const finished = !!calibration.reachPalm
  const gesture = CALIBRATION_GESTURES[calibration.index]
  const distance = ready && !finished && !!calibration.scissors
  const caption = status === 'permission' ? '카메라 사용을 허용해 주세요.'
    : status === 'model' ? '손 인식을 준비하고 있습니다.'
      : finished ? '손 확인을 마쳤습니다.'
        : distance ? calibration.restPalm ? '손을 카메라 쪽으로 뻗어 주세요.' : '평소 거리에서 손바닥을 펴 주세요.'
          : gesture === 'rock' ? '한 손으로 주먹을 쥐어 주세요.'
            : gesture === 'paper' ? '손바닥을 펴 주세요.'
              : '한 손으로 가위를 내 주세요.'
  const waiting = status !== 'ready' || finished && !readySpace
  const canRetry = wait >= WAIT_RETRY_MS && (status === 'model' || finished && !readySpace)
  return <section className="access-layout access-calibration" aria-labelledby="calibration-title">
    <div className="access-copy">
      <div aria-live="polite"><h1 id="calibration-title" ref={heading} tabIndex={-1}>{caption}</h1></div>
      {ready && !finished && (!store.frame && calibration.warn ? <p>밝은 곳에서 손 전체를 보여 주세요.</p>
        : !distance && gesture === 'scissors' && <p>{calibration.failures >= 2
          ? '검지와 중지를 펴 보세요.'
          : '검지와 중지, 또는 엄지와 검지를 펴 주세요.'}</p>)}
      {waiting && wait >= WAIT_NOTICE_MS && <p>{finished ? '복도를 불러오는 중…' : '시간이 걸리고 있습니다.'}</p>}
      {distance && <button className="stage-button" disabled={!calibration.canCapture} onClick={capture}>
        {calibration.restPalm ? '뻗은 거리 확인' : '평소 거리 확인'}</button>}
      {canRetry && <button className="stage-button" onClick={retry}>
        {finished ? '복도 다시 불러오기' : '손 인식 다시 준비'}</button>}
    </div>
    {ready && !finished && <HandPreview frame={store.frame} confirmed={store.confirmed} />}
    <footer className="access-footer"><button className="stage-link" onClick={restart}>처음으로</button></footer>
  </section>
}

export function RecoveryView({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => heading.current?.focus(), [title])
  return <section className="stage-recovery" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
    <div className="access-layout">
      <div className="access-copy">
        <h1 id="recovery-title" ref={heading} tabIndex={-1}>{title}</h1>
        {children}
      </div>
    </div>
  </section>
}
