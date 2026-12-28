import { setOutline, type HandFrames } from './handFrames'
import { DuelHands } from './DuelHands'
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { CAMERA_C, DOOR_MOVE_S, ROOM } from '../components/space/layout'
import { CHOICE_HOLD_S, HAND_LOST_SCRATCH_S, HAND_LOST_WARN_S } from '../game/config'
import type { PlayerHand } from '../game/rules'
import { BindingPen } from '../spikes/hand/BindingPen'
import { alignPen } from '../spikes/hand/penPose'
import { caughtOnPen, FIST, FollowMotion, PALM_OPEN, release } from './ghostMotion'
import { PaneTrace } from './PaneTrace'
import { DEFAULT_PALM_LEN_M, POSITION_SMOOTHING } from '../spikes/hand/config'
import { curlFor, poseRightHand } from '../spikes/hand/fakeHand'
import { GhostHand } from '../spikes/hand/GhostHand'
import { GhostController } from '../spikes/hand/ghostRule'
import { HologramHand } from '../spikes/hand/HologramHand'
import { handFlex, VIDEO_ASPECT, type HandStore } from '../spikes/hand/handInput'
import { basisFromPoints, handToWorld, type HandWorld, type SharedPose } from '../spikes/hand/handSpace'
import type { FlexAngles } from '../spikes/hand/landmarks'
import type { StagePlayer } from './presentation'

const GLASS_CENTER = [-ROOM.W / 2, CAMERA_C.target[1], CAMERA_C.target[2]] as const
// Frame the same tracked skeleton at arm's length in the camera plane.
// Only the display transforms change. Camera samples still drive all hit tests.
function frameHand(group: THREE.Group, hand: HandWorld, camera: THREE.PerspectiveCamera, down: number, bob: number, wristY: number) {
  const wrist = hand.points[0]
  const depth = 0.46
  const height = depth * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const scale = height / THREE.MathUtils.lerp(0.59, 0.44, down)
  const x = THREE.MathUtils.lerp(0.14, -0.062, down) + THREE.MathUtils.clamp(wrist.x * 0.24, -0.06, 0.06)
  const y = -0.13 - .049 * down + THREE.MathUtils.clamp((wrist.y + 0.09) * 0.35, -0.05, 0.05) + bob - down * .19 * THREE.MathUtils.smoothstep(wristY, .78, 1)
  group.scale.setScalar(scale)
  group.quaternion.copy(camera.quaternion)
  group.position.set(x * height * camera.aspect, y * height, -depth)
    .addScaledVector(wrist, -scale).applyQuaternion(camera.quaternion).add(camera.position)
}

const BANG_MS = 420
const POINTING: FlexAngles = { ...FIST, index: PALM_OPEN.index }
const SCRATCH: FlexAngles = { thumb: [10, 16, 12], index: [6, 22, 45], middle: [8, 28, 47],
  ring: [12, 30, 50], pinky: [18, 40, 50] }
const REST_POINTS = poseRightHand(curlFor('paper')).map(p => new THREE.Vector3(...p).add(new THREE.Vector3(0, -0.13, 0.15)))
const REST_HAND = { points: REST_POINTS, basis: basisFromPoints(REST_POINTS, 'right') }

function template(gesture: 'rock' | 'paper' | 'scissors', kind?: 'index-middle' | 'thumb-index') {
  const points = poseRightHand(curlFor(gesture, kind)).map(p => new THREE.Vector3(...p))
  const basis = basisFromPoints(points, 'right').invert()
  return points.map(p => p.applyMatrix4(basis))
}

const HAND_POINTS = {
  rock: template('rock'), paper: template('paper'),
  'index-middle': template('scissors', 'index-middle'), 'thumb-index': template('scissors', 'thumb-index'),
}

function poseHand(hw: HandWorld, hand: PlayerHand, kind: keyof typeof HAND_POINTS) {
  const points = HAND_POINTS[hand === 'scissors' || hand === 'scissors-bound' ? kind : hand]
  return { basis: hw.basis, points: points.map(p => p.clone().applyMatrix4(hw.basis)) }
}

function offsetHand(hand: HandWorld, y: number): HandWorld {
  const basis = hand.basis.clone()
  basis.elements[13] += y
  return { basis, points: hand.points.map(p => p.clone().add(new THREE.Vector3(0, y, 0))) }
}

function AmbientHands({ store, player, frames }: { store: HandStore; player: StagePlayer; frames: HandFrames }) {
  const pose = useRef<SharedPose>({ holo: null, ghostHand: null, ghost: null, raw: 'none', palmLen: DEFAULT_PALM_LEN_M })
  const { size, camera } = useThree()
  const pane = useMemo(() => new PaneTrace(), [])
  useEffect(() => () => pane.dispose(), [pane])
  const follow = useMemo(() => new FollowMotion(), [])
  const controller = useMemo(() => new GhostController(), [])
  const last = useRef<{ hand: HandWorld; flex: FlexAngles } | null>(null)
  const current = useRef<HandWorld | null>(null)
  const locked = useRef<{ hand: HandWorld; round: StagePlayer['round'] } | null>(null)
  const group = useRef<THREE.Group>(null)
  const glass = useRef<THREE.Group>(null)
  const pen = useRef<THREE.Group>(null)
  const onPalmLen = useCallback((m: number) => { pose.current.palmLen = m }, [])
  function ghostOutline(points: THREE.Vector3[] | null) {
    pane.update(points, player, pose.current.glassGap)
    const showsHand = player.round?.ghost && player.showsResult && player.phase !== 'change'
    setOutline(frames.ghost.current, showsHand ? points : null, camera)
    const mine = frames.mine.current
    const ghost = frames.ghost.current
    if (!showsHand || !mine || !ghost || mine.style.visibility !== 'visible' || ghost.style.visibility !== 'visible') return
    const ownLabel = mine.firstElementChild?.getBoundingClientRect()
    const ghostLabel = ghost.firstElementChild?.getBoundingClientRect()
    if (!ownLabel || !ghostLabel) return
    if (ownLabel.left < ghostLabel.right && ghostLabel.left < ownLabel.right
      && ownLabel.top < ghostLabel.bottom && ghostLabel.top < ownLabel.bottom) {
      const left = ownLabel.left <= ghostLabel.left
      mine.setAttribute('data-edge', left ? 'left' : 'right')
      ghost.setAttribute('data-edge', left ? 'right' : 'left')
      ghost.setAttribute('data-below', String(mine.dataset.below !== 'true'))
    }
  }

  useFrame(() => {
    const out = pose.current
    const t = player.now()
    if (player.paused) return
    const { state, phase, round, view } = player
    const listening = view === 'question' || view === 'realization' || view === 'no99'
    const visible = listening || view === 'ascend' || view === 'stage1' || phase === 'return' || view === 'stage2' || view === 'end-jumpscare'
    const f = visible && (!listening || phase === 'refocus') && view !== 'end-jumpscare' ? store.frame : null
    const lockedRound = round?.hand && ['locked', 'throw', 'result', 'change'].includes(phase)
    const age = t - player.phaseSince
    const down = player.downAmount
    const warning = state.hand.lostWarned && !state.hand.present
    const attack = view === 'end-jumpscare'
    const lostAge = state.hand.lostSince === null ? 0 : t - state.hand.lostSince
    const scrape = warning ? THREE.MathUtils.smoothstep(lostAge - HAND_LOST_SCRATCH_S * 1000, 0, 930) : 0
    const rush = attack ? THREE.MathUtils.smoothstep(age, 0, 370) : 0
    out.glassGap = .092
    const pointing = view === 'stage1' && phase === 'change' && round?.outcome === 'lose'
      && t - player.phaseSince < DOOR_MOVE_S * 1000
    const kind = state.scissors ?? store.rawScissors ?? 'index-middle'
    if (lockedRound && locked.current?.round !== round) locked.current = { hand: last.current?.hand ?? REST_HAND, round }
    if (f) {
      const hw = handToWorld(f.landmarks, f.handedness, VIDEO_ASPECT, size.width / size.height, out.palmLen)
      if (current.current) {
        hw.points.forEach((p, i) => p.lerp(current.current!.points[i], 1 - POSITION_SMOOTHING))
        hw.basis = basisFromPoints(hw.points, f.handedness)
      }
      current.current = hw
      last.current = { hand: hw, flex: handFlex(f) }
    } else current.current = null

    if (lockedRound && round?.hand) {
      const bouncing = phase === 'throw'
      const bob = bouncing ? player.throwBounce(t) : 0
      const shown = bouncing && round.hand !== 'scissors-bound' ? 'rock' : round.hand
      const hand = offsetHand(locked.current!.hand, bob)
      out.holo = poseHand(hand, shown, kind)
      out.raw = shown === 'scissors-bound' ? 'scissors' : shown
      out.ghostHand = hand
      const revealing = phase === 'result'
      out.snapGhost = true
      const bound = round.hand === 'scissors-bound'
      const base = pointing ? POINTING : !revealing && phase !== 'change' ? (bound ? PALM_OPEN : FIST)
        : round.ghost === 'rock' ? FIST : PALM_OPEN
      if (revealing && round.action === 'scissors-fail') {
        out.ghost = controller.animate(t, 'scissors-fail', kind, FIST)
      } else {
        const grip = bound && revealing ? caughtOnPen(kind, age) : base
        out.ghost = controller.animate(t, 'mirror', kind, grip)
      }
      if (revealing && round.outcome === 'lose') out.glassGap *= 1 - .85 * THREE.MathUtils.smoothstep(age, 0, 620)
      if (revealing && bound) out.glassGap += .14 * release(age)
    } else {
      locked.current = null
      const emptyResult = phase === 'result' && !round?.hand
      out.holo = emptyResult ? null : current.current && state.bound ? poseHand(current.current, 'scissors-bound', kind) : current.current
      out.raw = out.holo && state.bound ? 'scissors' : store.confirmed
      out.ghostHand = visible ? last.current?.hand ?? REST_HAND : null
      out.snapGhost = attack
      const bangAge = t - player.bangAt
      if (visible && (warning || bangAge < BANG_MS || attack)) {
        const tap = lostAge - HAND_LOST_WARN_S * 1000
        const gap = tap < 420 ? .052 * (1 - Math.sin(Math.PI * (tap % 210) / 210)) : 0
        out.glassGap = attack ? 0 : warning ? gap : .092 * (1 - Math.sin(bangAge / BANG_MS * Math.PI))
        const base = attack ? PALM_OPEN : warning ? state.hand.lostScratched ? SCRATCH : PALM_OPEN : FIST
        out.ghost = { action: 'mirror', base, tremble: PALM_OPEN, freezePose: false }
      } else if (listening || emptyResult) {
        const curl = view === 'question' && state.questionReadyAt !== null ? 34 * (1 - Math.cos(age / 135)) : 0
        const base: FlexAngles = curl ? { ...POINTING, index: [curl * .6, curl, curl * .4] } : PALM_OPEN
        out.glassGap = .016
        out.ghost = { action: 'mirror', base, tremble: PALM_OPEN, freezePose: false }
      } else if (!last.current || !visible) {
        out.ghost = { action: 'mirror', base: PALM_OPEN, tremble: PALM_OPEN, freezePose: false }
      } else {
        const own: PlayerHand | null = state.bound ? 'scissors-bound' : store.raw === 'none' ? null : store.raw
        const delayed = follow.read({ ...last.current, time: t, own }, kind, state.stage1.losses + state.stage2.losses)
        out.ghostHand = delayed.hand
        out.ghost = delayed.ghost
      }
    }

    if (glass.current && out.ghostHand) {
      const e = out.ghostHand.basis.elements
      const scale = 1 + 5.1 * rush
      // Keep the pane stationary. The hand expands behind it on loss of tracking.
      glass.current.scale.setScalar(scale)
      const nearY = GLASS_CENTER[1] - .039 + e[13] * .22 - .166 * down - .106 * scrape
      const nearZ = GLASS_CENTER[2] - .05 - e[12] * .17 + .249 * down
      const y = THREE.MathUtils.lerp(nearY, 1.26 - .075 * scale, rush)
      const z = THREE.MathUtils.lerp(nearZ, .075, rush)
      glass.current.position.set(GLASS_CENTER[0], y - e[13] * scale, z + e[12] * scale)
    }
    if (attack && age > 710) out.ghostHand = null
    if (phase === 'change' || listening && phase !== 'refocus' || view === 'no13' && phase !== 'return') out.holo = null
    if (group.current && out.holo && camera instanceof THREE.PerspectiveCamera) {
      frameHand(group.current, out.holo, camera, down, phase === 'throw' ? player.throwBounce(t) : 0, lockedRound ? 0 : f?.landmarks[0].y ?? 0)
    }
    const holder = pen.current
    if (holder) {
      holder.visible = state.bound && !!out.holo
      if (holder.visible && out.holo) {
        const a = out.holo.points[6]
        const b = out.holo.points[kind === 'thumb-index' ? 3 : 10]
        alignPen(holder, a, b)
      }
    }
    setOutline(frames.mine.current, (phase === 'input' || lockedRound && phase !== 'throw')
      ? out.holo?.points ?? null : null,
      camera, group.current ?? undefined)
    if (frames.mine.current) {
      const heldSince = state.selection.heldSince
      const progress = lockedRound ? 1
        : heldSince === null ? 0 : Math.min(1, Math.max(0, (t - heldSince) / (CHOICE_HOLD_S * 1000)))
      frames.mine.current.style.setProperty('--hand-progress', String(progress))
    }
  }, -0.5)

  return (
    <>
      <primitive object={pane.mesh} />
      <group ref={glass} name="ghost-at-glass" rotation={[0, Math.PI / 2, 0]}>
        <GhostHand pose={pose} paused={() => player.paused} onPalmLen={onPalmLen} binding={player.state.bound ? player.state.scissors : null} onLandmarks={ghostOutline} />
      </group>
      <group ref={group}>
        <HologramHand pose={pose} />
        <BindingPen holder={pen} />
      </group>
    </>
  )
}

export function Hands(props: { duelGlass: boolean; store: HandStore; player: StagePlayer; frames: HandFrames }) {
  const { view, phase } = props.player
  if (view === 'stage1' || view === 'stage2') return <>
    <DuelHands {...props} />
    {phase === 'change' && <AmbientHands {...props} />}
  </>
  return <AmbientHands {...props} />
}
