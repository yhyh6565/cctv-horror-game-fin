/* eslint-disable react-hooks/immutability -- R3F updates the camera and projected hit areas each frame. */
import { addAfterEffect, Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, type RefObject } from 'react'
import * as THREE from 'three'
import { ElevatorSpace } from '../components/space/ElevatorSpace'
import { CAMERA_C, CORRIDOR, DOOR_STAGES, EYE_HEIGHT, PANEL_BUTTONS, ROOM } from '../components/space/layout'
import type { SpaceFinish } from '../components/space/surfaces'
import { Post } from '../../spikes/mirror/Post'
import type { HandStore } from '../spikes/hand/handInput'
import type { FloorTarget, HitArea } from './cameraInput'
import { Hands, type HandFrames } from './Hands'
import { LOOK_RETURN_MS, WALK, type StagePlayer } from './presentation'

const FOG = '#080b08'
const CABIN: SpaceFinish = { concrete: '034', brushedSteel: true, rubberTiles: true, fingerprints: true, aged: true, horror: true, surfaceStudy: true }
const pose = (eye: THREE.Vector3Tuple, target: THREE.Vector3Tuple, fov: number) => ({
  eye: new THREE.Vector3(...eye),
  rotation: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(
    new THREE.Vector3(...eye), new THREE.Vector3(...target), new THREE.Vector3(0, 1, 0),
  )),
  fov,
})
const CORRIDOR_POSE = pose([0, EYE_HEIGHT, -4.6], [0.08, 1.21, -0.775], 55)
const CALL_POSE = pose([0.14, EYE_HEIGHT, -1.67], [0.42, 1.22, -0.775], 61)
const BOARD_POSE = pose([0, EYE_HEIGHT, 0.47], [-0.24, 1.41, -ROOM.D / 2], 61)
const C = pose([...CAMERA_C.eye], [...CAMERA_C.target], CAMERA_C.fov)
const EXIT = pose([0.02, EYE_HEIGHT, CORRIDOR.startZ + 2.5], [0, 1.45, CORRIDOR.startZ], 55)
const EXIT_DOOR = pose([0.05, EYE_HEIGHT, 0.28], [0, 1.43, -1.3], 62)
type Pose = typeof C

export interface LookAngles { x: number; y: number }
export interface PanelAreas { floors: FloorTarget[]; open: HitArea | null }
function ease(t: number, duration: number) {
  return THREE.MathUtils.smoothstep(t, 0, duration)
}

function CameraRig({ player, targets, angles, onDoorPan }: {
  player: StagePlayer; targets: RefObject<PanelAreas>; angles: RefObject<LookAngles>; onDoorPan: (pan: number) => void
}) {
  const scratch = useMemo(() => ({
    door: new THREE.Vector3(), inverse: new THREE.Quaternion(), projected: new THREE.Vector3(), euler: new THREE.Euler(0, 0, 0, 'YXZ'), offset: new THREE.Quaternion(),
  }), [])
  useFrame(({ camera }) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const t = player.now()
    const elapsed = t - player.entered
    let from: Pose = C
    let to: Pose = C
    let k = 1
    switch (player.view) {
      case 'calibration':
      case 'corridor': {
        const travel = player.calledLiftAt === null ? 0 : t - player.calledLiftAt
        const boarding = travel - WALK.approach - WALK.doorOpen
        if (boarding < 0) {
          from = CORRIDOR_POSE
          to = CALL_POSE
          k = ease(travel, WALK.approach)
        } else {
          from = CALL_POSE
          to = BOARD_POSE
          k = ease(boarding, WALK.board)
        }
        break
      }
      case 'boarding':
      case 'panel-ride':
      case 'end-absent':
        to = BOARD_POSE
        break
      case 'ascend':
        from = BOARD_POSE
        k = ease(elapsed, WALK.turn)
        break
      case 'no3':
        from = elapsed < WALK.doorOpen ? C : EXIT_DOOR
        to = elapsed < WALK.doorOpen ? EXIT_DOOR : EXIT
        k = elapsed < WALK.doorOpen ? ease(elapsed, WALK.doorOpen) : ease(elapsed - WALK.doorOpen, WALK.exit)
        break
    }
    camera.position.lerpVectors(from.eye, to.eye, k)
    camera.quaternion.slerpQuaternions(from.rotation, to.rotation, k)
    if (player.view === 'end-jumpscare') camera.position.x -= 0.42 * ease(elapsed, 420)
    const bang = t - player.bangAt
    if (bang < 340) camera.position.y += Math.sin(bang / 12) * 0.011 * (1 - bang / 340)
    const look = player.look === 'active' ? 1 : player.look === 'returning' ? 1 - ease(t - player.lookChangedAt, LOOK_RETURN_MS) : 0
    if (look) {
      scratch.euler.set(angles.current.y * look, angles.current.x * look, 0)
      camera.quaternion.multiply(scratch.offset.setFromEuler(scratch.euler))
    } else if (player.look === 'idle') {
      angles.current.x = 0
      angles.current.y = 0
    }
    const fov = THREE.MathUtils.lerp(from.fov, to.fov, k)
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
    scratch.door.set(0, EYE_HEIGHT, -ROOM.D / 2).sub(camera.position)
    onDoorPan(scratch.door.applyQuaternion(scratch.inverse.copy(camera.quaternion).invert()).normalize().x)
    if (player.view !== 'boarding') {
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

function CorridorWindow() {
  return <group position={[0, 1.45, CORRIDOR.startZ + 0.05]}>
    <mesh position={[0, -0.25, 0]}><boxGeometry args={[1.6, 2.4, 0.08]} /><meshStandardMaterial color="#454944" /></mesh>
    <mesh position={[0, 0, 0.05]}><boxGeometry args={[1.18, 0.94, 0.055]} /><meshStandardMaterial color="#66716b" /></mesh>
    <mesh position={[0, 0, 0.082]}><planeGeometry args={[1.1, 0.86]} />
      <meshStandardMaterial color="#829ba1" roughness={0.83} emissive="#29353a" emissiveIntensity={0.9} />
    </mesh>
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

export function StageScene({ player, store, targets, angles, frames, onReady, onError, onDoorPan, onRendererReady }: {
  player: StagePlayer; store: HandStore; targets: RefObject<PanelAreas>; angles: RefObject<LookAngles>; frames: HandFrames
  onReady: (ready: boolean) => void
  onError: (stage: 'space' | 'render') => void
  onDoorPan: (pan: number) => void
  onRendererReady: (ready: boolean) => void
}) {
  const { red, floorRed } = DOOR_STAGES[player.doorStage]
  return (
    <Canvas aria-label="엘리베이터와 거울" camera={{ near: 0.025, far: 36, fov: CAMERA_C.fov }} dpr={[1, 2]}
      onCreated={() => onRendererReady(true)} gl={{ antialias: false, powerPreference: 'high-performance' }}
      fallback={<p>3D 화면을 열 수 없습니다.</p>}>
      <color attach="background" args={[FOG]} />
      <fogExp2 attach="fog" args={[FOG, 0.068]} />
      <RenderWatch onError={onError} />
      <CameraRig player={player} targets={targets} angles={angles} onDoorPan={onDoorPan} />
      <Suspense fallback={null}>
        <ElevatorSpace finish={CABIN} door={player.duel ? { mode: 'duel', stage: player.doorStage } : { mode: 'normal', open: player.actualDoor }}
          activeSeconds={player.seconds} doorChangedAt={player.doorChangedAt / 1000} doorFrom={player.doorFrom}
          floorChangedAt={player.view === 'stage1' && player.roomChange ? player.roomChange.at / 1000 : undefined}
          mirrorLight={{ shaft: red, spill: floorRed, fill: player.mirrorFill }}
          floorDisplay={player.floorDisplay}
          ledOn callLit={player.calledLiftAt !== null && !player.actualDoor}
          litButtons={player.state.panel.pressedFloor === null ? [] : [String(player.rideFloor)]}
          landingNotice={<RepairNotice />}
          onCall={player.view === 'corridor' ? () => player.callLift() : undefined} />
        {player.view === 'no3' && <CorridorWindow />}
        <Hands player={player} store={store} frames={frames} />
        <Post on msaa={4} paused={() => player.paused} />
        <SpaceReady onReady={onReady} />
      </Suspense>
    </Canvas>
  )
}
