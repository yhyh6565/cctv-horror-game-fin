/* eslint-disable react-hooks/immutability -- R3F updates the camera and projected hit areas each frame. */
import { addAfterEffect, Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, type RefObject } from 'react'
import * as THREE from 'three'
import { ElevatorSpace } from '../components/space/ElevatorSpace'
import { CAMERA_C, CAMERA_OPEN_BUTTON, CAR_PANEL, CORRIDOR, DOOR_STAGES, EYE_HEIGHT, PANEL_BUTTONS, ROOM } from '../components/space/layout'
import { Box, type SpaceFinish, type SpaceMaterials } from '../components/space/surfaces'
import { Post } from '../../spikes/mirror/Post'
import type { HandStore } from '../spikes/hand/handInput'
import type { FloorTarget, HitArea } from './cameraInput'
import { Hands } from './Hands'
import { optimizeAreaLightMaterials } from './areaLightMaterials'
import type { HandFrames } from './handFrames'
import { wipeAnswer } from './frost'
import { GLASS, WALK, type StagePlayer } from './presentation'

const FOG = '#080b08'
const CABIN: SpaceFinish = { concrete: '034', brushedSteel: true, rubberTiles: true, fingerprints: true, aged: true, horror: true, surfaceStudy: true }
const pose = (eye: THREE.Vector3Tuple, target: THREE.Vector3Tuple, fov: number) => ({
  eye: new THREE.Vector3(...eye),
  rotation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(
    new THREE.Vector3(...eye), new THREE.Vector3(...target), new THREE.Vector3(0, 1, 0),
  )),
  fov,
})
const TITLE = pose([-0.15, EYE_HEIGHT, -3.4], [1.14, 1.32, -0.78], 42)
const CORRIDOR_POSE = pose([0.03, EYE_HEIGHT, -3.25], [0.17, 1.37, -0.78], 50)
const NOTICE = pose([0.47, EYE_HEIGHT, -1.41], [CORRIDOR.call.position[0], 1.52, CORRIDOR.landingZ], 38)
const CALL_POSE = pose([0.36, EYE_HEIGHT, -1.64], [0.19, 1.29, -0.775], 54)
const BOARD_POSE = pose([0, EYE_HEIGHT, 0.47], [-0.24, 1.41, -ROOM.D / 2], 61)
const C = pose([-0.19, EYE_HEIGHT, 0.39], [-0.8, 1.5, 0.085], 35)
const DOWN = pose([0.16, EYE_HEIGHT, 0.39], [-0.8, 0.91, 0.06], 62)
const PANEL = pose([0.1, EYE_HEIGHT, 0.43], [-0.97, 1.46, -0.58], 30)
const SLIT = pose([0.02, EYE_HEIGHT, 0.3], [0, 1.18, -ROOM.D / 2], 39)
const THRESHOLD = pose([0, EYE_HEIGHT, 0.5], [0, 0.53, -ROOM.D / 2], 56)
const LED = pose([-0.52, 1.54, -0.18], [CAR_PANEL.x, CAR_PANEL.led.y, -ROOM.D / 2 + CAR_PANEL.led.depth], 15)
const EXIT = pose([0, 1.5, CORRIDOR.startZ + 1.54], [0, 1.45, CORRIDOR.startZ], 43)
const TURN_BACK = pose(EXIT.eye.toArray(), [0, 1.45, 0], 60)
const INSIDE = pose([0, EYE_HEIGHT, 0.27], [0, 1.44, 1.4], 64)
const OPEN = pose([...CAMERA_OPEN_BUTTON.eye], [...CAMERA_OPEN_BUTTON.target], CAMERA_OPEN_BUTTON.fov)
const EXIT_DOOR = pose([0.05, EYE_HEIGHT, 0.28], [0, 1.43, -1.3], 62)
type Pose = typeof C

export interface PanelAreas { floors: FloorTarget[]; open: HitArea | null }
function ease(t: number, duration: number) {
  return THREE.MathUtils.smoothstep(t, 0, duration)
}

function CameraRig({ player, targets, overlay, onDoorPan }: {
  player: StagePlayer; targets: RefObject<PanelAreas>; overlay: RefObject<HTMLDivElement | null>; onDoorPan: (pan: number) => void
}) {
  const scratch = useMemo(() => ({
    door: new THREE.Vector3(), inverse: new THREE.Quaternion(), projected: new THREE.Vector3(),
  }), [])
  useFrame(({ camera }) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const t = player.now()
    const elapsed = t - player.entered
    let from: Pose = C
    let to: Pose = C
    let k = 1
    const age = t - player.phaseSince
    const change = player.roomChange
    const door = change?.firstLoss ? SLIT : THRESHOLD
    const endPose = change?.outcome === 'lose' ? door : PANEL
    switch (player.view) {
      case 'warning':
        to = TITLE
        break
      case 'calibration':
      case 'corridor': {
        if (player.calledLiftAt === null) {
          if (elapsed < WALK.noticeHold) {
            from = CORRIDOR_POSE
            to = NOTICE
            k = ease(elapsed, WALK.noticeApproach)
          } else {
            from = NOTICE
            to = CALL_POSE
            k = ease(elapsed - WALK.noticeHold, WALK.noticePullback)
          }
        } else {
          const boarding = t - player.calledLiftAt - WALK.approach - WALK.doorOpen
          from = CALL_POSE
          to = BOARD_POSE
          k = ease(boarding, WALK.board)
        }
        break
      }
      case 'end-jumpscare':
      case 'realization':
      case 'stage2':
      case 'stage1':
        if (player.phase === 'ready' && change && player.view === 'stage1') {
          from = endPose
          to = C
          k = ease(age, 760)
        } else if (player.downAmount) {
          to = DOWN
        } else if (player.phase === 'change') {
          // The mirror seam and the real LED fit together until the turn.
          const turn = change?.firstLoss ? 945 : 1160
          if (age < turn || endPose === PANEL) {
            to = PANEL
            k = ease(age, 345)
          } else {
            from = PANEL
            to = door
            k = ease(age - turn, change?.firstLoss ? 345 : 520)
          }
        }
        break
      case 'no13':
        if (player.phase === 'return') {
          from = LED
          to = C
          k = ease(age, 810)
        } else {
          from = endPose
          to = LED
          k = ease(elapsed, 800)
        }
        break
      case 'boarding':
      case 'panel-ride':
      case 'end-absent':
        to = BOARD_POSE
        break
      case 'ascend':
        from = BOARD_POSE
        k = ease(elapsed, WALK.turn)
        break
      case 'end-home':
        to = EXIT
        break
      case 'no11':
        to = OPEN
        break
      case 'no10':
      case 'no3':
        if (player.phase === 'walk-back') {
          const alignAt = GLASS.walkBack - GLASS.align
          if (age < GLASS.turnBack) {
            from = EXIT
            to = TURN_BACK
            k = ease(age, GLASS.turnBack)
          } else if (age < alignAt) {
            from = TURN_BACK
            to = INSIDE
            k = ease(age - GLASS.turnBack, alignAt - GLASS.turnBack)
          } else {
            from = INSIDE
            to = OPEN
            k = ease(age - alignAt, GLASS.align - 120)
          }
          break
        }
        from = elapsed < WALK.doorOpen ? C : EXIT_DOOR
        to = elapsed < WALK.doorOpen ? EXIT_DOOR : EXIT
        k = elapsed < WALK.doorOpen ? ease(elapsed, WALK.doorOpen) : ease(elapsed - WALK.doorOpen, WALK.exit)
        break
    }
    camera.position.lerpVectors(from.eye, to.eye, k)
    camera.quaternion.slerpQuaternions(from.rotation, to.rotation, k)
    const bang = t - player.bangAt
    if (bang < 340) camera.position.y += Math.sin(bang / 12) * 0.011 * (1 - bang / 340)
    const stop = player.stoppedAtTop
    const contact = stop ? t - (player.floorChangedAt ?? -Infinity) : player.phase === 'change' ? age : Infinity
    if (contact < 145) camera.position.y += Math.sin(contact / 14) * 0.002 * (1 - contact / 145)
    const fov = THREE.MathUtils.lerp(from.fov, to.fov, k)
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
    if (overlay.current) overlay.current.hidden = (player.view === 'no3' || player.view === 'no10')
      && camera.position.z <= -ROOM.D / 2
    scratch.door.set(0, EYE_HEIGHT, -ROOM.D / 2).sub(camera.position)
    onDoorPan(scratch.door.applyQuaternion(scratch.inverse.copy(camera.quaternion).invert()).normalize().x)
    const aligning = player.phase === 'walk-back' && age >= GLASS.walkBack - GLASS.align
    if (player.view !== 'boarding' && !aligning) {
      targets.current = { floors: [], open: null }
      return
    }
    const project = (x: number, y: number, z: number) => {
      const p = scratch.projected.set(x, y, z).project(camera)
      return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }
    }
    const areas: PanelAreas = { floors: [], open: null }
    for (const { id, position: [x, y, z], size: [w, h] } of PANEL_BUTTONS) {
      const corners = [-1, 1].flatMap(i => [-1, 1].map(j => project(x + i*w/2, y + j*h/2, z)))
      const xx = corners.map(p => p.x)
      const yy = corners.map(p => p.y)
      const area = {
        center: project(x, y, z),
        radius: { x: (Math.max(...xx) - Math.min(...xx)) / 2, y: (Math.max(...yy) - Math.min(...yy)) / 2 },
      }
      if (id === 'open') areas.open = area
      else areas.floors.push({ ...area, floor: Number(id) })
    }
    targets.current = areas
  }, -2)
  return null
}

// Paint the answer on the same plane as the condensation so it stays on the glass during the turn.
function CorridorWindow({ player, materials }: { player: StagePlayer; materials: SpaceMaterials }) {
  const frost = useMemo(() => {
    const canvas = document.createElement('canvas')
    const w = canvas.width = 1024
    const h = canvas.height = 800
    const ctx = canvas.getContext('2d')!
    const glow = ctx.createRadialGradient(w * .47, h * .42, 0, w / 2, h / 2, 650)
    glow.addColorStop(0, '#dce8db')
    glow.addColorStop(.6, '#a2b8b2')
    glow.addColorStop(1, '#2a3f40')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    const random = THREE.MathUtils.seededRandom
    random(437)
    for (let i = 0; i < 4500; i++) {
      const x = random() * w, y = random() * h
      const size = random() ** 7 * 4 + .5
      ctx.fillStyle = '#13232324'
      ctx.fillRect(x, y, size, size + (i % 27 === 0 ? 110 * random() : 0))
      ctx.fillStyle = '#ffffff4d'
      ctx.fillRect(x, y + size, size, 1)
    }
    ctx.save()
    ctx.translate(w / 2, 64)
    ctx.rotate(-.06)
    const reflected = ctx.createLinearGradient(0, -52, 0, 78)
    reflected.addColorStop(0, '#e6ffe500')
    reflected.addColorStop(.35, '#effff86b')
    reflected.addColorStop(.55, '#fffbe43c')
    reflected.addColorStop(1, '#f0fff000')
    ctx.fillStyle = reflected
    ctx.fillRect(-430, -52, 820, 130)
    ctx.fillStyle = '#f6ffe4ab'
    ctx.fillRect(-370, -4, 693, 7)
    ctx.fillRect(-370, 12, 693, 5)
    ctx.restore()
    for (let i = 0; i < 570; i++) {
      const x = random() * w, y = random() * h
      const size = (1 - Math.sin(x / w * Math.PI)) * 4 + random() * 2
      ctx.fillStyle = '#2138393b'
      ctx.beginPath()
      ctx.ellipse(x, y, size * .6, size, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff9e'
      ctx.fillRect(x - .3 * size, y + .4 * size, size * .5, 1.5)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const strip = document.createElement('canvas')
    strip.width = w
    strip.height = 192
    const pen = strip.getContext('2d')!
    const writing = new THREE.CanvasTexture(strip)
    writing.colorSpace = THREE.SRGBColorSpace
    writing.minFilter = THREE.LinearFilter
    writing.generateMipmaps = false
    return { texture, pen, writing, drawn: 0 }
  }, [])
  useEffect(() => () => {
    frost.texture.dispose()
    frost.writing.dispose()
  }, [frost])
  useFrame(() => {
    const text = player.glassAnswer
    if (!text) return
    const progress = player.phase === 'writing' ? Math.min(1, (player.now() - player.phaseSince) / GLASS.reveal) : 1
    const drawn = Math.round(progress * 100)
    if (drawn === frost.drawn) return
    frost.drawn = drawn
    wipeAnswer(frost.pen, text, drawn / 100)
    frost.writing.needsUpdate = true
  })
  return <group position={[0, 1.45, CORRIDOR.startZ + 0.05]}>
    <Box at={[0, -0.25, 0]} size={[CORRIDOR.width, CORRIDOR.height, 0.08]} material={materials.plaster} />
    <mesh position={[0, 0, 0.05]}><boxGeometry args={[1.22, .98, .055]} /><meshStandardMaterial color="#292d2a" /></mesh>
    <mesh position={[0, 0, .082]}><planeGeometry args={[1.1, .86]} />
      <meshBasicMaterial map={frost.texture} />
    </mesh>
    <mesh position={[0, .035, .083]}><planeGeometry args={[1.1, 1.1 * 192 / 1024]} />
      <meshBasicMaterial map={frost.writing} transparent depthWrite={false} />
    </mesh>
    {[-1, 1].map(s => <group key={s}>
      <mesh position={[0, s * .441, .091]}><boxGeometry args={[1.14, .023, .021]} /><meshStandardMaterial color="#181d19" /></mesh>
      <mesh position={[s * .561, 0, .091]}><boxGeometry args={[.023, .86, .021]} /><meshStandardMaterial color="#181d19" /></mesh>
      <Box at={[0, s * .471, .091]} size={[1.22, .038, .056]} radius={0.0025} material={materials.trim} />
      <Box at={[s * .591, 0, .091]} size={[.038, .905, .056]} radius={0.0025} material={materials.trim} />
      <mesh position={[s * .582, 0, .12]}><boxGeometry args={[.003, .905, .003]} /><meshBasicMaterial color="#6a756d" /></mesh>
      {[-1, 1].map(side => <mesh key={side} position={[s * .594, side * .427, .12]}>
        <sphereGeometry args={[.007, 8, 6]} /><meshStandardMaterial color="#292622" />
      </mesh>)}
    </group>)}
    <Box at={[0, -.5, .108]} size={[1.28, .027, .164]} radius={0.003} material={materials.steel} />
  </group>
}

function RepairNotice() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 462
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#d9d1b6'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.strokeStyle = '#827c6d'
    ctx.lineWidth = 4
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32)
    ctx.fillStyle = '#332b21'
    ctx.textAlign = 'center'
    ctx.font = 'bold 51px sans-serif'
    ctx.fillText('-수리 중-', 192, 154)
    ctx.font = '29px sans-serif'
    ctx.fillText('빠르게 고치겠습니다.', 192, 268)
    ctx.fillText('행복나라아파트 경비실', 192, 325)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    return map
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return <mesh name="repair-notice" position={[CORRIDOR.call.position[0], 1.55, CORRIDOR.landingZ - 0.014]}
    rotation={[0, Math.PI, -0.035]}>
    <planeGeometry args={[0.205, 0.247]} />
    <meshStandardMaterial map={texture} emissiveMap={texture} emissive="#777264" emissiveIntensity={0.5} />
  </mesh>
}

// Suspense has mounted the room and the hand's skin/contact material hooks.
// Revisit only when the stage switches its room or hand assembly.
function StageAreaLights({ view, roomChange }: { view: StagePlayer['view']; roomChange: boolean }) {
  const scene = useThree(state => state.scene)
  useEffect(() => { optimizeAreaLightMaterials(scene) }, [scene, view, roomChange])
  return null
}

function SpaceReady({ onReady }: { onReady: (ready: boolean) => void }) {
  useEffect(() => {
    const remove = addAfterEffect(() => {
      remove()
      onReady(true)
    })
    return remove
  }, [onReady])
  return null
}

function RenderWatch({ onError }: { onError: (stage: 'render') => void }) {
  const { gl } = useThree()
  useEffect(() => {
    const canvas = gl.domElement
    const lost = (event: Event) => {
      event.preventDefault()
      onError('render')
    }
    canvas.addEventListener('webglcontextlost', lost)
    return () => canvas.removeEventListener('webglcontextlost', lost)
  }, [gl, onError])
  return null
}

export function StageScene({ player, store, targets, frames, overlay, onReady, onError, onDoorPan, onRendererReady }: {
  player: StagePlayer; store: HandStore; targets: RefObject<PanelAreas>; frames: HandFrames
  overlay: RefObject<HTMLDivElement | null>
  onReady: (ready: boolean) => void
  onError: (stage: 'space' | 'render') => void
  onDoorPan: (pan: number) => void
  onRendererReady: (ready: boolean) => void
}) {
  const duelGlass = player.view === 'stage1' || player.view === 'stage2'
  const { red, floorRed } = DOOR_STAGES[player.doorStage]
  return (
    <Canvas aria-label="엘리베이터와 거울" camera={{ near: 0.025, far: 36, fov: CAMERA_C.fov }} dpr={[1, 2]}
      onCreated={() => onRendererReady(true)} gl={{ antialias: false, powerPreference: 'high-performance' }}
      fallback={<p>3D 화면을 열 수 없습니다.</p>}>
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, 0.068]} />
      <RenderWatch onError={onError} />
      <CameraRig player={player} targets={targets} overlay={overlay} onDoorPan={onDoorPan} />
      <Suspense fallback={null}>
        <ElevatorSpace finish={CABIN} duelMirror={duelGlass} door={player.duel ? { mode: 'duel', stage: player.doorStage } : { mode: 'normal', open: player.actualDoor }}
          activeSeconds={player.seconds} doorChangedAt={player.doorChangedAt / 1000} doorFrom={player.doorFrom}
          floorChangedAt={player.floorChangedAt === undefined ? undefined : player.floorChangedAt / 1000}
          flutterSince={player.flutterSince}
          mirrorLight={{ shaft: red, spill: floorRed, fill: player.mirrorFill }}
          floorDisplay={player.floorDisplay}
          ledOn callLit={player.calledLiftAt !== null && !player.actualDoor}
          litButtons={player.view === 'no11' && player.state.hold.inside ? ['open']
            : player.state.panel.pressedFloor === null ? [] : [String(player.rideFloor)]}
          landingNotice={player.view === 'no3' ? undefined : <RepairNotice />}
          renderLandingEnd={player.view === 'no3'
            ? materials => <CorridorWindow player={player} materials={materials} /> : undefined}
          onCall={player.view === 'corridor' ? () => player.callLift() : undefined} />
        <Hands player={player} store={store} frames={frames} duelGlass={duelGlass} />
        <Post on msaa={4} paused={() => player.paused} />
        <StageAreaLights view={player.view} roomChange={player.phase === 'change'} />
        <SpaceReady onReady={onReady} />
      </Suspense>
    </Canvas>
  )
}
