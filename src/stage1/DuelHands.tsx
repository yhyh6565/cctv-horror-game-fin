import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { ROOM } from '../components/space/layout'
import { DEFAULT_PALM_LEN_M, FIST_DEG } from '../spikes/hand/config'
import { GhostHand } from '../spikes/hand/GhostHand'
import { HologramHand } from '../spikes/hand/HologramHand'
import { basisFromPoints, handToWorld, type SharedPose } from '../spikes/hand/handSpace'
import { FINGERS, type FlexAngles } from '../spikes/hand/landmarks'
import { VIDEO_ASPECT, type HandFrame, type HandStore } from '../spikes/hand/handInput'
import { DUEL_TIMING as TIMING } from '../game/config'
import { CONTACT_DEPTH } from './cameraInput'
import type { StagePlayer } from './presentation'
import { arrangeDuelLabels, setOutline, type HandFrames } from './handFrames'
import { DuelBeat } from './DuelBeat'

interface Tracked { frame: HandFrame; reach: number; gesture: HandStore['raw'] }
const PANE: THREE.Vector3Tuple = [-ROOM.W / 2, 1.495, .065]
const DEPTH_METRES = { far: .215, touch: .006, ghostPress: .008, release: .28 }
const OPEN = Object.fromEntries(FINGERS.map(finger => [finger, [0, 0, 0]])) as FlexAngles
const FIST = FIST_DEG as FlexAngles
const PRINT_SIZE = { pixels: 128, width: .28, height: .32 }
const TIPS = [4, 8, 12, 16, 20]

function createPalmPrint() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PRINT_SIZE.pixels
  const ctx = canvas.getContext('2d')!
  const texture = new THREE.CanvasTexture(canvas)
  function paint(points: THREE.Vector3[], palm: THREE.Vector3, centre: THREE.Vector3) {
    const p = PRINT_SIZE.pixels
    ctx.clearRect(0, 0, p, p)
    for (const [joint, radius] of [[palm, 15], ...TIPS.map(i => [points[i], 5] as const)] as const) {
      const x = p * (.5 + (joint.x - centre.x) / PRINT_SIZE.width)
      const y = p * (.5 - (joint.y - centre.y) / PRINT_SIZE.height)
      const fog = ctx.createRadialGradient(x, y, 0, x, y, radius)
      fog.addColorStop(0, '#dee2ccd9')
      fog.addColorStop(.5, '#d4dbbf8a')
      fog.addColorStop(1, '#c8d7cf00')
      ctx.fillStyle = fog
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
    }
    texture.needsUpdate = true
  }
  return { texture, paint }
}

export function DuelHands({ store, player, frames }: { store: HandStore; player: StagePlayer; frames: HandFrames }) {
  const last = useRef<Tracked | null>(null)
  const contactPose = useRef<Tracked | null>(null)
  const escape = useRef<number | null>(null)
  const lastTouch = useRef<Tracked | null>(null)
  const resultPose = useRef<Tracked | null>(null)
  const pane = useRef<THREE.Group>(null)
  const print = useRef<THREE.Mesh>(null)
  const markMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const lastPrint = useRef<Tracked | null>(null)
  const fingerprint = useMemo(() => createPalmPrint(), [])
  useEffect(() => () => fingerprint.texture.dispose(), [fingerprint])
  const { camera, size } = useThree()

  const pose = useRef<SharedPose>({ holo: null, ghost: null, raw: 'none', palmLen: DEFAULT_PALM_LEN_M })
  const onPalmLen = useCallback((metres: number) => { pose.current.palmLen = metres }, [])

  useFrame(() => {
    const out = pose.current
    const duel = player.state.duel
    const node = frames.mine.current
    const transform = pane.current
    if (!transform || player.paused) return
    const result = player.showsResult ? player.round : null
    const tracked = store.frame ? { frame: store.frame, reach: player.reach, gesture: store.raw } : null
    if (tracked?.gesture === 'paper' && tracked.reach >= CONTACT_DEPTH) lastTouch.current = tracked
    if (!result) {
      escape.current = duel?.escapeAt ?? null
      if (tracked) last.current = tracked
      resultPose.current = null
    } else resultPose.current ??= last.current
    const own = result ? resultPose.current : tracked
    const mirrored = own ?? last.current
    if (duel?.contactAt != null) contactPose.current ??= lastTouch.current ?? mirrored
    else if (!result) contactPose.current = null
    const contact = contactPose.current
    const time = player.now()
    const escapeAt = escape.current
    const caught = escapeAt !== null && time <= escapeAt
    const peel = escapeAt === null ? 0 : THREE.MathUtils.smoothstep(time, escapeAt - 540, escapeAt)
    const retreat = escapeAt === null ? 1 : THREE.MathUtils.smoothstep(time, escapeAt, escapeAt + 340)
    const beatAge = time - player.lastBeatAt
    const bob = beatAge >= 0 && beatAge < 270 ? Math.sin(beatAge * Math.PI / 270) : 0
    const lostAge = duel?.lostAt == null ? 0 : time - duel.lostAt
    const knocking = lostAge >= TIMING.warn && lostAge < TIMING.warn + 420
    const scrape = lostAge >= TIMING.scratch ? THREE.MathUtils.smoothstep(lostAge, TIMING.scratch, TIMING.lost) : 0

    function layout(tracked: Tracked, gap: number, bobY = 0) {
      const { frame } = tracked
      const hand = handToWorld(frame.landmarks, frame.handedness, VIDEO_ASPECT, size.width / size.height, out.palmLen)
      const centre = hand.points[0].clone().lerp(hand.points[9], .60)
      const x = THREE.MathUtils.clamp((.51 - (frame.landmarks[0].x + frame.landmarks[9].x) / 2) * .65, -.235, .235)
      const y = THREE.MathUtils.clamp((.55 - (frame.landmarks[0].y + frame.landmarks[9].y) / 2) * .48, -.13, .15)
      for (const p of hand.points) {
        p.sub(centre)
        p.x += x
        p.y += y + bobY
        p.z = Math.max(.002, p.z + gap)
      }
      hand.basis = basisFromPoints(hand.points, frame.handedness)
      return hand
    }

    function distance(tracked: Tracked) {
      return THREE.MathUtils.lerp(DEPTH_METRES.far, DEPTH_METRES.touch, Math.min(1, tracked.reach / CONTACT_DEPTH))
    }

    out.holo = own && (!result || result.hand) ? layout(own, distance(own), -.023 * bob) : null
    out.raw = result?.hand === 'scissors-bound' ? 'scissors' : result?.hand ?? duel?.recognized ?? 'none'
    const returnSpot = !own && !result && mirrored ? layout(mirrored, distance(mirrored)) : null
    setOutline(node, (out.holo ?? returnSpot)?.points ?? null, camera, transform)
    node?.setAttribute('data-lost', String(!!returnSpot))

    const stop = contact && retreat < 1 ? contact : null
    const ghostSource = stop ?? mirrored
    const gap = stop
      ? THREE.MathUtils.lerp(DEPTH_METRES.ghostPress, mirrored ? distance(mirrored) : DEPTH_METRES.release, retreat)
      : ghostSource ? distance(ghostSource) : DEPTH_METRES.far
    const tap = knocking ? Math.abs(Math.sin((lostAge - TIMING.warn) * Math.PI / 210)) : 0
    const ghostGap = THREE.MathUtils.lerp(gap, DEPTH_METRES.touch, Math.max(tap, scrape))
    const resultAge = time - player.phaseSince
    const farewellGap = DEPTH_METRES.ghostPress + (resultAge < 650
      ? .035 * Math.abs(Math.sin(resultAge * Math.PI / 175))
      : .60 * THREE.MathUtils.smoothstep(resultAge, 650, 1450))
    out.glassGap = result?.outcome === 'win' ? farewellGap : ghostGap
    const resistance = caught ? Math.sin(time / 28) * .004 * (1 + bob * 2 + peel) : 0
    out.ghostHand = ghostSource ? layout(ghostSource, ghostGap, stop ? resistance : -.027 * bob - .07 * scrape) : null
    if (result?.outcome === 'win' && resultAge >= 1450) out.ghostHand = null
    const ghostFist = !caught && (result?.ghost === 'rock' || (!result && duel?.lostAt == null && mirrored?.gesture === 'rock'))
    const grip = FINGERS.map((finger, index) => {
      const individual = THREE.MathUtils.smoothstep(peel * 5 - index * .72, 0, 1)
      const angles: [number, number, number] = [individual * 26, individual * 35, individual * 22]
      return [finger, angles]
    })
    const tremble = FINGERS.map((finger, index) => {
      const flex = caught ? (1 + bob * 2.4) * Math.sin(time / 23 + index * 1.2) : 0
      return [finger, [flex, flex * .8, flex * .55]]
    })
    const base = caught && !result ? Object.fromEntries(grip) as FlexAngles : ghostFist ? FIST : OPEN
    out.ghost = { action: 'mirror', base, tremble: Object.fromEntries(tremble) as FlexAngles, freezePose: false }
    out.snapGhost = Boolean(result)
    if (print.current && markMaterial.current) {
      print.current.visible = !!contact && (caught || retreat < 1)
      if (contact && contact !== lastPrint.current) {
        lastPrint.current = contact
        const points = layout(contact, DEPTH_METRES.touch).points
        const palm = points[0].clone().lerp(points[9], .61)
        const centre = palm.clone()
        centre.y += .035
        print.current.position.set(centre.x, centre.y, .004)
        fingerprint.paint(points, palm, centre)
      }
      markMaterial.current.opacity = (.31 + .1 * bob) * (1 - retreat)
    }
  }, -1)

  return <>
    <DuelBeat player={player} />
    <group ref={pane} position={PANE} rotation={[0, Math.PI / 2, 0]}>
      <HologramHand pose={pose} />
      <GhostHand pose={pose} onPalmLen={onPalmLen} includeWristEnd paused={() => player.paused}
        onLandmarks={points => {
          setOutline(frames.ghost.current, points, camera)
          arrangeDuelLabels(frames)
        }} />
      <mesh ref={print} visible={false} renderOrder={2}>
        <planeGeometry args={[PRINT_SIZE.width, PRINT_SIZE.height]} />
        <meshBasicMaterial ref={markMaterial} map={fingerprint.texture} opacity={0} transparent depthWrite={false} />
      </mesh>
    </group>
  </>
}
