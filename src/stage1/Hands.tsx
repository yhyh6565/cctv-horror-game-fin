import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { CAMERA_C, DOOR_MOVE_S, ROOM } from '../components/space/layout'
import { STAGE1_HOLD_S } from '../game/config'
import { GHOST_IDLE, type PlayerHand } from '../game/rules'
import { DEFAULT_PALM_LEN_M, FIST_DEG, POSITION_SMOOTHING } from '../spikes/hand/config'
import { curlFor, poseRightHand } from '../spikes/hand/fakeHand'
import { GhostHand } from '../spikes/hand/GhostHand'
import { GhostController } from '../spikes/hand/ghostRule'
import { HologramHand } from '../spikes/hand/HologramHand'
import { handFlex, VIDEO_ASPECT, type HandStore } from '../spikes/hand/handInput'
import { basisFromPoints, handToWorld, type HandWorld, type SharedPose } from '../spikes/hand/handSpace'
import { FINGERS, type FlexAngles } from '../spikes/hand/landmarks'
import type { StagePlayer } from './presentation'

export interface HandFrames {
  mine: RefObject<HTMLDivElement | null>
  ghost: RefObject<HTMLDivElement | null>
}
const GLASS_CENTER = [-ROOM.W / 2, CAMERA_C.target[1], CAMERA_C.target[2]] as const
const BANG_MS = 420
const PALM_OPEN = Object.fromEntries(FINGERS.map(finger => [finger, [0, 0, 0]])) as FlexAngles
const POINTING: FlexAngles = { ...FIST_DEG as FlexAngles, index: PALM_OPEN.index }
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

function shiftDepth(hand: HandWorld, z: number): HandWorld {
  const basis = hand.basis.clone()
  basis.elements[14] = z
  return { points: hand.points, basis }
}

function offsetHand(hand: HandWorld, y: number): HandWorld {
  const basis = hand.basis.clone()
  basis.elements[13] += y
  return { basis, points: hand.points.map(p => p.clone().add(new THREE.Vector3(0, y, 0))) }
}

function setOutline(node: HTMLElement | null, points: THREE.Vector3[] | null, camera: THREE.Camera, world?: THREE.Object3D) {
  if (!node) return
  if (!points) {
    node.style.visibility = 'hidden'
    return
  }
  const bounds = new THREE.Box2()
  const p = new THREE.Vector3()
  for (const point of points) {
    p.copy(point)
    world?.localToWorld(p)
    p.project(camera)
    bounds.expandByPoint(new THREE.Vector2((p.x + 1) * 50, (1 - p.y) * 50))
  }
  const { min, max } = bounds
  if (max.x < 0 || max.y < 0 || min.x > 100 || min.y > 100 || max.x - min.x > 55 || max.y - min.y > 70) {
    node.style.visibility = 'hidden'
    return
  }
  node.style.left = `calc(${min.x}% - var(--hand-pad))`
  node.style.top = `calc(${min.y}% - var(--hand-pad))`
  node.style.width = `calc(${max.x - min.x}% + 2 * var(--hand-pad))`
  node.style.height = `calc(${max.y - min.y}% + 2 * var(--hand-pad))`
  node.style.visibility = 'visible'
  node.dataset.below = String(min.y < 9)
  node.dataset.edge = max.x > 90 ? 'left' : min.x < 10 ? 'right' : ''
}

export function Hands({ store, player, frames }: { store: HandStore; player: StagePlayer; frames: HandFrames }) {
  const pose = useRef<SharedPose>({ holo: null, ghostHand: null, ghost: null, raw: 'none', palmLen: DEFAULT_PALM_LEN_M })
  const { size, camera } = useThree()
  const controller = useMemo(() => new GhostController(), [])
  const last = useRef<{ hand: HandWorld; flex: FlexAngles } | null>(null)
  const current = useRef<HandWorld | null>(null)
  const locked = useRef<{ hand: HandWorld; round: StagePlayer['round'] } | null>(null)
  const group = useRef<THREE.Group>(null)
  const pen = useRef<THREE.Mesh>(null)
  const up = useMemo(() => new THREE.Vector3(0, 1, 0), [])
  const onPalmLen = useCallback((m: number) => { pose.current.palmLen = m }, [])
  function ghostOutline(points: THREE.Vector3[] | null) {
    const showsHand = player.round?.ghost && player.showsResult
    setOutline(frames.ghost.current, showsHand ? points : null, camera)
    const mine = frames.mine.current
    const ghost = frames.ghost.current
    if (!showsHand || !mine || !ghost || mine.style.visibility !== 'visible' || ghost.style.visibility !== 'visible') return
    const ownLabel = mine.firstElementChild?.getBoundingClientRect()
    const ghostLabel = ghost.firstElementChild?.getBoundingClientRect()
    if (!ownLabel || !ghostLabel) return
    if (ownLabel.left < ghostLabel.right && ghostLabel.left < ownLabel.right
      && ownLabel.top < ghostLabel.bottom && ghostLabel.top < ownLabel.bottom) {
      // eslint-disable-next-line react-hooks/immutability -- Align the two projected DOM labels after measuring them.
      mine.dataset.edge = ownLabel.left <= ghostLabel.left ? 'left' : 'right'
      ghost.dataset.edge = mine.dataset.edge === 'left' ? 'right' : 'left'
      ghost.dataset.below = String(mine.dataset.below !== 'true')
    }
  }

  useFrame(() => {
    const out = pose.current
    const t = player.now()
    if (player.paused) return
    const { state, phase, round, view } = player
    const visible = view === 'ascend' || view === 'stage1' || view === 'no13' || view === 'stage2' || view === 'question' || view === 'end-jumpscare'
    const f = visible && view !== 'end-jumpscare' ? store.frame : null
    const lockedRound = round?.hand && (view === 'stage1' && ['locked', 'throw', 'result', 'change'].includes(phase)
      || player.showsResult && (view === 'stage2' || view === 'question'))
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
      const duringBeat = phase === 'throw'
      const bob = duringBeat ? player.throwBounce(t) : 0
      const shown = duringBeat && round.hand !== 'scissors-bound' ? 'rock' : round.hand
      const hand = offsetHand(locked.current!.hand, bob)
      out.holo = poseHand(hand, shown, kind)
      out.raw = shown === 'scissors-bound' ? 'scissors' : shown
      out.ghostHand = hand
      out.snapGhost = duringBeat || phase === 'result' || pointing
      out.ghost = {
        action: 'mirror',
        base: pointing ? POINTING : ((duringBeat || phase === 'locked') && round.hand !== 'scissors-bound')
          || round.ghost === 'rock' ? FIST_DEG as FlexAngles : PALM_OPEN,
        tremble: PALM_OPEN,
        freezePose: false,
      }
    } else {
      locked.current = null
      out.holo = current.current && state.bound ? poseHand(current.current, 'scissors-bound', kind) : current.current
      out.raw = out.holo && state.bound ? 'scissors' : store.confirmed
      out.ghostHand = visible ? last.current?.hand ?? null : null
      out.snapGhost = false
      const warning = state.hand.lostWarned && !state.hand.present
      const preBeat = view === 'stage2' && state.stage2.nextBeatAt !== null && state.stage2.nextBeatAt - t <= 600
      const bangAge = t - player.bangAt
      if (visible && (warning || bangAge < BANG_MS || view === 'end-jumpscare')) {
        const scratching = warning && state.hand.lostScratched
        const reach = warning && bangAge >= BANG_MS ? 0.03 : view === 'end-jumpscare' ? 0.012
          : THREE.MathUtils.lerp(0.12, 0.015, Math.sin(bangAge / BANG_MS * Math.PI))
        const hand = shiftDepth(last.current?.hand ?? REST_HAND, reach)
        out.ghostHand = scratching ? offsetHand(hand, Math.sin(t / 26) * 0.007) : hand
        out.ghost = { action: 'mirror', base: scratching ? SCRATCH : warning && bangAge >= BANG_MS ? PALM_OPEN : FIST_DEG as FlexAngles,
          tremble: PALM_OPEN, freezePose: false }
      } else if (pointing || preBeat) {
        out.ghost = { action: 'mirror', base: POINTING, tremble: PALM_OPEN, freezePose: false }
      } else if (last.current) {
        const own: PlayerHand | null = state.bound ? 'scissors-bound' : store.raw === 'none' ? null : store.raw
        const action = own ? GHOST_IDLE[own] : 'mirror'
        out.ghost = controller.animate(t, action === 'bound-open' ? 'open' : action, kind, last.current.flex)
      }
    }

    const holder = pen.current
    if (holder) {
      holder.visible = state.bound && !!out.holo
      if (holder.visible && out.holo) {
        const a = out.holo.points[6]
        const b = out.holo.points[kind === 'thumb-index' ? 3 : 10]
        holder.position.copy(a).lerp(b, 0.5)
        holder.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
      }
    }
    setOutline(frames.mine.current, (view === 'stage1' && phase === 'input' || lockedRound && phase !== 'throw')
      ? out.holo?.points ?? null : null,
      camera, group.current ?? undefined)
    if (frames.mine.current) {
      const heldSince = state.stage1.heldSince
      const progress = lockedRound ? 1
        : heldSince === null ? 0 : Math.min(1, Math.max(0, (t - heldSince) / (STAGE1_HOLD_S * 1000)))
      frames.mine.current.style.setProperty('--hand-progress', String(progress))
    }
  }, -0.5)

  return (
    <group ref={group} position={GLASS_CENTER} rotation={[0, Math.PI / 2, 0]}>
      <GhostHand pose={pose} paused={() => player.paused} onPalmLen={onPalmLen} binding={player.state.bound ? player.state.scissors : null} onLandmarks={ghostOutline} />
      <HologramHand pose={pose} />
      <mesh ref={pen} visible={false}>
        <cylinderGeometry args={[0.0035, 0.0035, 0.112, 8]} />
        <meshBasicMaterial color="#bcf7ee" />
      </mesh>
    </group>
  )
}
