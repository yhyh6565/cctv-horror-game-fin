import { Environment, Lightformer } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode, type RefObject } from 'react'
import * as THREE from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { CallPlate, CarPanel, useButtonLabels, useFloorDisplay } from './Controls'
import { DustRim, SurfaceDetail, useAgeDetails, useSurfaceDetails, type AgeDetails, type SurfaceDetails } from './details'
import { CarDoors, useDoorMotion, type DuelDoorStage, type MirrorLight } from './Doors'
import { DUEL_GLASS } from './duelGlass'
import { DuelMirrorFrame, useDuelMirrorFrame, type MirrorFrame } from './DuelMirrorFrame'
import { Doorway, useDoorwayLighting, type CabinLighting } from './Doorway'
import { CORRIDOR, DOOR, DOOR_STAGES, MIRROR, MIRROR_FRAME_WIDTH, RAIL, ROOM } from './layout'
import { StairLanding } from './StairLanding'
import { CarVent, LandingHardware } from './ResidentialFixtures'
import { Box, useSpaceMaterials, type SpaceFinish, type SpaceMaterials, type Vec3 } from './surfaces'
import { GLASS_TINT, GLASS_TRANSMIT, GLASS_TRANSMIT_FIRST, MIRROR_COPIES_DEFAULT } from '../../../spikes/mirror/tuning'

RectAreaLightUniformsLib.init()

interface MirrorRoom {
  side: -1 | 1
  copy: number
}

export interface ElevatorSpaceProps {
  duelMirror?: boolean
  finish: SpaceFinish
  door: { mode: 'normal'; open: boolean } | { mode: 'duel'; stage: DuelDoorStage }
  mirrorLight: MirrorLight
  floorDisplay: string
  ledOn: boolean
  callLit: boolean
  litButtons: readonly string[]
  snapDoors?: boolean
  activeSeconds?: () => number
  doorChangedAt?: number
  doorFrom?: number
  flutterSince?: number
  floorChangedAt?: number
  landingNotice?: ReactNode
  renderLandingEnd?: (materials: SpaceMaterials) => ReactNode
  corridor?: boolean
  mirrorCopies?: { left: number; right: number }
  onCall?: () => void
  onOpenButton?: () => void
  renderHand?: (room: MirrorRoom | null) => ReactNode
}

const { W, D, H } = ROOM
const FRONT_Z = -D / 2
const WALL_DEPTH = 0.024
const GLASS_H = MIRROR.yMax - MIRROR.yMin
const GLASS_W = MIRROR.zMax - MIRROR.zMin
const GLASS_Y = (MIRROR.yMin + MIRROR.yMax) / 2
const PAINT_LINE = 0.91
const BULKHEAD = 0.035
const JAMB_BACKING_INSET = 0.0015
const NO_MIRROR_LIGHT: MirrorLight = { shaft: 0, spill: 0, fill: 0 }

const CABIN_CRIMSON = new THREE.Color('#ff527f')

function Fluorescent({
  at, length, material, warmth, intensity, cabin, diffuser,
}: {
  at: Vec3; length: number; material: THREE.Material; warmth: string; intensity: number
  diffuser?: THREE.Texture
  cabin?: RefObject<CabinLighting>
}) {
  const tubeRadius = 0.011
  const tube = useRef<THREE.MeshBasicMaterial>(null)
  const down = useRef<THREE.RectAreaLight>(null)
  const up = useRef<THREE.RectAreaLight>(null)
  const white = useMemo(() => new THREE.Color(warmth), [warmth])
  const coverGain = diffuser ? 1.33 : 2.15
  const glow = useMemo(() => white.clone().multiplyScalar(coverGain), [white, coverGain])
  useFrame(() => {
    if (!cabin || !tube.current || !down.current || !up.current) return
    const { white: dim, red } = cabin.current
    down.current.color.copy(white).lerp(CABIN_CRIMSON, red)
    up.current.color.copy(down.current.color)
    down.current.intensity = intensity * dim
    up.current.intensity = down.current.intensity * 0.29
    tube.current.color.copy(down.current.color).multiplyScalar(coverGain * dim)
  })
  return (
    <group position={at}>
      <Box at={[0, 0, 0]} size={[diffuser ? .154 : .085, .029, length + .054]} material={material} />
      {diffuser ? <mesh position={[0, -.019, 0]}>
        <boxGeometry args={[.136, .025, length]} />
        <meshBasicMaterial ref={tube} color={glow} map={diffuser} />
      </mesh> : <>
      <mesh position={[0, -0.021, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[tubeRadius, tubeRadius, length, 14]} />
        <meshBasicMaterial ref={tube} color={glow} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, -0.021, side * (length / 2 - 0.014)]}
          rotation={[Math.PI / 2, 0, 0]} material={material}>
          <cylinderGeometry args={[0.014, 0.014, 0.034, 14]} />
        </mesh>
      ))}
      </>}
      <rectAreaLight ref={down} name={cabin ? 'cabin-downlight' : undefined}
        position={[0, -0.041, 0]} rotation={[-Math.PI / 2, 0, 0]}
        args={[warmth, intensity, 0.082, length]} />
      <rectAreaLight ref={up} position={[0, -0.147, 0]} rotation={[Math.PI / 2, 0, 0]}
        args={[warmth, intensity * 0.29, 0.069, length]} />
    </group>
  )
}

function Rail({
  at, length, across, materials, detail, aged,
}: {
  at: Vec3; length: number; across?: boolean; materials: SpaceMaterials; detail: SurfaceDetails; aged: boolean
}) {
  return (
    <group position={at} rotation={[0, across ? Math.PI / 2 : 0, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.residential?.rails[across ? 2 : at[0] < 0 ? 0 : 1] ?? materials.handrail}>
        <cylinderGeometry args={[RAIL.radius, RAIL.radius, length, 20]} />
      </mesh>
      <mesh position={[0, 0, -0.14]} rotation={[Math.PI / 2, 0, 0]} material={aged ? detail.railPolish : detail.scuff}>
        <cylinderGeometry args={[RAIL.radius + 0.00045, RAIL.radius + 0.00045, 0.26, 20, 1, true]} />
      </mesh>
      {across && [-1, 1].map(side => (
        <Box key={side} at={[-RAIL.offset / 2, 0, side * length * 0.34]}
          size={[RAIL.offset, 0.018, 0.038]} radius={0.002} material={materials.darkTrim} />
      ))}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, 0, side * (length / 2 - 0.05)]} material={materials.darkTrim}>
          <sphereGeometry args={[RAIL.radius * 1.12, 12, 8]} />
        </mesh>
      ))}
    </group>
  )
}

function SideWall({ side, materials, detail, aged, fittedFrame }: {
  fittedFrame?: MirrorFrame | null
  side: -1 | 1; materials: SpaceMaterials; detail: SurfaceDetails; aged: boolean
}) {
  const x = side * W / 2
  const faceX = x + side * WALL_DEPTH / 2
  const rimX = x - side * 0.009
  const frame = MIRROR_FRAME_WIDTH
  const endDepth = (D - GLASS_W) / 2
  const towardCar: Vec3 = [0, -side * Math.PI / 2, 0]
  const wear = side < 0 ? materials.cabinWear?.left : materials.cabinWear?.right
  return (
    <>
      <Box at={[faceX, MIRROR.yMin / 2, 0]} size={[WALL_DEPTH, MIRROR.yMin, D]} uvOrigin={[0, MIRROR.yMin / 2, 0]} material={wear?.lower ?? materials.lowerSteel} />
      <Box at={[faceX, (H + MIRROR.yMax) / 2, 0]} size={[WALL_DEPTH, H - MIRROR.yMax, D]} uvOrigin={[0, (H + MIRROR.yMax) / 2, 0]} material={wear?.upper ?? materials.steel} />
      {fittedFrame && <DuelMirrorFrame side={side} frame={fittedFrame} />}
      {[-1, 1].map((edge) => {
        const endZ = edge * (GLASS_W + endDepth) / 2
        return (
          <group key={edge}>
            <Box at={[faceX, GLASS_Y, endZ]} size={[WALL_DEPTH, GLASS_H, endDepth]}
              material={wear?.upper ?? materials.steel} uvOrigin={[0, GLASS_Y, endZ]} />
            {!fittedFrame && <>
              <Box at={[rimX, edge < 0 ? MIRROR.yMin : MIRROR.yMax, 0]} size={[0.016, frame, GLASS_W + frame]}
                material={materials.trim} />
              <Box at={[rimX, GLASS_Y, edge * GLASS_W / 2]} size={[0.016, GLASS_H - frame, frame]} material={materials.trim} />
              <Box at={[rimX - side * 0.009, GLASS_Y, edge * (GLASS_W - frame) / 2]}
                size={[0.004, GLASS_H - frame, 0.003]} material={materials.darkTrim} />
            </>}
            <Box at={[x - side * RAIL.offset / 2, RAIL.y, edge * 0.43]} size={[RAIL.offset, 0.018, 0.038]}
              material={materials.darkTrim} />
            <SurfaceDetail at={[x - side * 0.001, RAIL.y - 0.005, edge * 0.43]}
              size={[0.072, 0.047]} rotation={towardCar} material={detail.contact} />
          </group>
        )
      })}
      <Box at={[rimX, 0.036, 0]} size={[0.016, 0.072, D]} material={materials.darkTrim} />
      <SurfaceDetail at={[x - side * 0.001, RAIL.y - 0.055, -0.19]}
        size={[0.43, 0.115]} rotation={towardCar} material={detail.scuff} />
      <Rail at={[x - side * RAIL.offset, RAIL.y, 0]} length={GLASS_W - 0.07} materials={materials} detail={detail} aged={aged} />
    </>
  )
}

function Bulkhead({ materials, detail, actual }: {
  materials: SpaceMaterials; detail: SurfaceDetails; actual: boolean
}) {
  // The reveal defines the clear opening. Keep its visible faces clear of the backing wall.
  const wallStart = DOOR.width / 2 + JAMB_BACKING_INSET
  const wallW = W / 2 - wallStart
  const height = actual ? CORRIDOR.height : H
  const headerBottom = DOOR.height + JAMB_BACKING_INSET
  const centerZ = (FRONT_Z + CORRIDOR.landingZ) / 2
  const depth = FRONT_Z - CORRIDOR.landingZ
  return (
    <>
      {actual && (
        <SurfaceDetail at={[0, DOOR.height / 2, CORRIDOR.landingZ - 0.005]}
          size={[DOOR.width + 0.121, DOOR.height + 0.063]} rotation={[0, Math.PI, 0]} material={detail.rim} />
      )}
      {[-1, 1].map((side) => {
        const x = side * (wallStart + wallW / 2)
        return (
          <group key={side}>
            <Box at={[x, height / 2, centerZ]} size={[wallW, height, depth]} material={materials.residential?.fascia ?? materials.steel}
              uvOrigin={[x, height / 2, 0]} />
            {actual && <>
              <Box at={[x, (PAINT_LINE + height) / 2, CORRIDOR.landingZ - 0.001]} size={[wallW, height - PAINT_LINE, 0.002]}
                material={materials.residential?.surround ?? materials.surfaceStudy?.jambPlaster ?? materials.plaster} uvOrigin={[x, (PAINT_LINE + height) / 2, 0]} />
              <Box at={[x, PAINT_LINE / 2, CORRIDOR.landingZ - 0.001]} size={[wallW, PAINT_LINE, 0.002]}
                material={materials.residential?.surround ?? materials.surfaceStudy?.jambPaint ?? materials.paint} uvOrigin={[x, PAINT_LINE / 2, 0]} />
              <Box at={[side * (wallStart + BULKHEAD / 2), DOOR.height / 2, CORRIDOR.landingZ - 0.008]}
                radius={0.0025} size={[BULKHEAD, DOOR.height, 0.016]} material={materials.surfaceStudy?.jambTrim ?? materials.trim} />
            </>}
          </group>
        )
      })}
      <Box at={[0, (headerBottom + height) / 2, centerZ]} size={[wallStart * 2, height - headerBottom, depth]} uvOrigin={[0, (headerBottom + height) / 2, 0]}
        material={materials.residential?.fascia ?? materials.steel} />
      {actual && <>
        <Box at={[0, (headerBottom + height) / 2, CORRIDOR.landingZ - 0.002]}
          size={[wallStart * 2, height - headerBottom, 0.004]} material={materials.residential?.surround ?? materials.plaster}
          uvOrigin={[0, (headerBottom + height) / 2, 0]} />
        <Box at={[0, DOOR.height + BULKHEAD / 2, CORRIDOR.landingZ - 0.008]}
          size={[2 * (wallStart + BULKHEAD), BULKHEAD, 0.016]} radius={0.0025} material={materials.trim} />
      </>}
    </>
  )
}

function Landing({ materials, detail, stairs }: { materials: SpaceMaterials; detail: SurfaceDetails; stairs: boolean }) {
  const { width, height, startZ, landingZ, rail, unitDoors } = CORRIDOR
  const length = landingZ - startZ
  const z = (landingZ + startZ) / 2
  const wallX = -width / 2
  const railW = rail.maxX - rail.minX
  const railX = (rail.minX + rail.maxX) / 2
  return (
    <group name="corridor">
      {materials.residential && <LandingHardware />}
      <Box at={[0, -0.03, z]} size={[width, 0.06, length]} uvOrigin={[0, 0, z]} material={materials.residential?.floor ?? materials.surfaceStudy?.concrete ?? materials.concreteFloor} />
      <Box at={[0, height + 0.02, z]} size={[width, 0.04, length]} uvOrigin={[0, 0, z]} material={materials.residential?.soffit ?? materials.plaster} />
      <Box at={[wallX - 0.02, (height + PAINT_LINE) / 2, z]} size={[0.04, height - PAINT_LINE, length]}
        material={materials.residential?.wall ?? materials.plaster} uvOrigin={[0, (height + PAINT_LINE) / 2, z]} />
      <Box at={[wallX - 0.02, PAINT_LINE / 2, z]} size={[0.04, PAINT_LINE, length]}
        material={materials.residential?.lower ?? materials.surfaceStudy?.wall ?? materials.paint} uvOrigin={[0, PAINT_LINE / 2, z]} />
      <Box at={[wallX + 0.005, 0.043, z]} size={[0.01, 0.086, length]} material={materials.concreteFloor} />
      <Box at={[railX, (rail.height - 0.04) / 2, z]} size={[railW, rail.height - 0.04, length]}
        uvOrigin={[0, (rail.height - .04) / 2, z]} material={materials.residential?.parapet ?? materials.surfaceStudy?.wall ?? materials.paint} />
      <Box at={[railX, rail.height - 0.02, z]} size={[railW, 0.04, length]} radius={0.006} uvOrigin={[0, 0, z]} material={materials.residential?.cap ?? materials.concreteFloor} />
      {stairs ? <StairLanding materials={materials} /> : <>
        <Box at={[0, (height + PAINT_LINE) / 2, startZ - 0.03]} size={[width, height - PAINT_LINE, 0.06]}
          material={materials.plaster} uvOrigin={[0, (height + PAINT_LINE) / 2, 0]} />
        <Box at={[0, PAINT_LINE / 2, startZ - 0.03]} size={[width, PAINT_LINE, 0.06]}
          material={materials.paint} uvOrigin={[0, PAINT_LINE / 2, 0]} />
        <Box at={[0, 0.043, startZ + 0.005]} size={[width, 0.086, 0.01]} material={materials.concreteFloor} />
      </>}
      {unitDoors.centersZ.map((doorZ, i) => (
        <group key={doorZ} name="unit-door" position={[wallX, 0, doorZ]}>
          <SurfaceDetail at={[0.001, unitDoors.height / 2 + 0.009, 0]}
            size={[unitDoors.width + 0.109, unitDoors.height + 0.073]} rotation={[0, Math.PI / 2, 0]}
            material={detail.rim} />
          <Box at={[0.01, unitDoors.height / 2 + 0.008, 0]}
            radius={0.003} size={[0.023, unitDoors.height + 0.028, unitDoors.width + 0.07]} material={materials.darkTrim} />
          <Box at={[0.025, unitDoors.height / 2, 0]}
            radius={0.002} size={[0.019, unitDoors.height, unitDoors.width]} material={materials.residential?.units[i] ?? materials.unitDoor} />
          <Box at={[0.035, 1.62, 0.015]} size={[0.004, 0.05, 0.096]} material={materials.trim} />
          <mesh position={[0.0375, 1.62, 0.015]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.091, 0.0455]} />
            <meshStandardMaterial map={detail.unitNumbers[i]} roughness={0.68} metalness={0.06} />
          </mesh>
          <SurfaceDetail at={[0.035, 0.994, 0.297]} size={[0.23, 0.16]}
            rotation={[0, Math.PI / 2, -0.28]} material={detail.scuff} />
          <SurfaceDetail at={[0.022, unitDoors.height / 2 + 0.02, 0.449]} size={[0.057, 0.32]}
            rotation={[0, Math.PI / 2, 0]} material={detail.scuff} />
          <mesh position={[0.043, 1.47, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.trim}>
            <cylinderGeometry args={[0.009, 0.009, 0.014, 12]} />
          </mesh>
          <Box at={[0.04, 0.98, 0.33]} size={[0.016, 0.12, 0.04]} material={materials.darkTrim} />
          <Box at={[0.062, 0.985, 0.305]} radius={0.004} size={[0.032, 0.016, 0.085]} material={materials.trim} />
        </group>
      ))}
      {[-1.55, -4.65, -7.65].map((lightZ) => (
        <Fluorescent key={lightZ} at={[0.02, height - 0.027, lightZ]} length={0.96}
          material={materials.liner} diffuser={materials.residential?.sheets.diffuser} warmth="#e1e8da" intensity={37} />
      ))}
    </group>
  )
}

/** One-sided backdrop at the landing. The exterior camera cannot see the mirror scenery behind it. */
function HideMirrorScenery({ rooms, side, openGallery }: { rooms: number; side: -1 | 1; openGallery: boolean }) {
  const span = (rooms + 1) * W
  const sideDepth = openGallery ? CORRIDOR.landingZ - CORRIDOR.startZ + .10 : DOOR.voidDepth
  const backdropZ = CORRIDOR.landingZ - 0.014
  return (
    <group name="landing-backdrop">
      <mesh position={[side * (W + span) / 2, 1.5, backdropZ]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[span, 8]} />
        <meshBasicMaterial color="#080b08" fog={false} />
      </mesh>
      <mesh position={[side * (W / 2 + 0.012), 1.5, CORRIDOR.landingZ - sideDepth / 2]}
        rotation={[0, -side * Math.PI / 2, 0]}>
        <planeGeometry args={[sideDepth, 8]} />
        <meshBasicMaterial color="#080b08" fog={false} />
      </mesh>
    </group>
  )
}

function MirrorPane({ x, side, first, end, redFill = 0, materials, detail, age, finished, contact }: {
  finished?: boolean; contact?: boolean
  x: number; side: number; first?: boolean; end?: boolean; redFill?: number
  materials: SpaceMaterials; detail: SurfaceDetails
  age?: AgeDetails | null
}) {
  return (
    <group position={[x, GLASS_Y, 0]} rotation={[0, -side * Math.PI / 2, 0]}>
      <mesh name="mirror-pane" renderOrder={contact && first ? DUEL_GLASS.layers.glass : 0}>
        <planeGeometry args={[GLASS_W, GLASS_H]} />
        {finished && first ? (
          // Write the contact plane after the reflected scene. Fingers on the near side
          // still pass the depth test; fragments reaching through the pane do not.
          <meshPhysicalMaterial color="#162523" ior={DUEL_GLASS.ior} roughness={.24}
            clearcoat={.32} clearcoatRoughness={.58} clearcoatRoughnessMap={materials.fingerprint.alphaMap}
            transparent opacity={1 - GLASS_TRANSMIT_FIRST} depthWrite={!!contact} />
        ) : <meshBasicMaterial color={end ? '#070a08' : finished ? '#182728' : GLASS_TINT} transparent={!end}
          opacity={end ? 1 : 1 - (first ? GLASS_TRANSMIT_FIRST : GLASS_TRANSMIT)}
          depthWrite={!!end} side={THREE.DoubleSide} />}
      </mesh>
      {redFill > 0 && (
        <mesh position={[0, 0, 0.001]} name="mirror-red-fill" renderOrder={contact && first ? DUEL_GLASS.layers.oil : 0}>
          <planeGeometry args={[GLASS_W - MIRROR_FRAME_WIDTH, GLASS_H - MIRROR_FRAME_WIDTH]} />
          <meshBasicMaterial color="#dc250f" opacity={redFill * 0.047} transparent depthWrite={false}
            side={THREE.DoubleSide} blending={THREE.AdditiveBlending} />
        </mesh>
      )}
      {first && materials.fingerprint.alphaMap && (
        <mesh name="mirror-handprints" renderOrder={contact ? DUEL_GLASS.layers.oil : 0} position={[0, 0, 0.002]} material={materials.fingerprint}>
          <planeGeometry args={[GLASS_W - MIRROR_FRAME_WIDTH, GLASS_H - MIRROR_FRAME_WIDTH]} />
        </mesh>
      )}
      {first && <SurfaceDetail at={[0, 0, 0.003]} size={[GLASS_W, GLASS_H]} material={detail.rim} order={1} />}
      {first && age && materials.residential && <mesh position={[0, 0, .001]} renderOrder={DUEL_GLASS.layers.oil}
        scale={[GLASS_W - .023, GLASS_H - .023, 1]} geometry={age.rimGeometry} material={materials.residential.silver} />}
      {first && age && <DustRim at={[0, 0, 0.004]} size={[GLASS_W - 0.023, GLASS_H - 0.023]}
        age={age} order={1} />}
    </group>
  )
}

/** Reusable metre-scale set. Camera, game state and hand presentation are supplied by its caller. */
export function ElevatorSpace(props: ElevatorSpaceProps) {
  const materials = useSpaceMaterials(props.finish)
  const finishedMirrors = !!materials.surfaceStudy || !!props.duelMirror
  const mirrorFrame = useDuelMirrorFrame(finishedMirrors, materials)
  const detail = useSurfaceDetails()
  const aged = props.finish.aged === true
  const age = useAgeDetails(aged, props.finish.horror === true, !!materials.surfaceStudy)
  const display = useFloorDisplay(props.floorDisplay)
  const labels = useButtonLabels(aged)
  const copies = props.mirrorCopies ?? { left: MIRROR_COPIES_DEFAULT, right: MIRROR_COPIES_DEFAULT }
  const { door } = props
  const duel = door.mode === 'duel'
  const gap = duel ? DOOR_STAGES[door.stage].gap : door.open ? DOOR.width : 0
  const pose = useDoorMotion(gap, duel ? door.stage : undefined, !!props.snapDoors, props.activeSeconds, props.doorChangedAt, props.doorFrom)
  const light = duel ? props.mirrorLight : NO_MIRROR_LIGHT
  const doorway = useDoorwayLighting(pose, duel ? door.stage : 0, light, materials.concreteFloor.map, materials.residential?.sheets['sump-floor'], props.activeSeconds, props.doorChangedAt, props.flutterSince)

  function room(reflection: MirrorRoom | null, flipped = false) {
    return (
      <>
        <Box at={[0, -WALL_DEPTH / 2, 0]} size={[W, WALL_DEPTH, D]} material={materials.cabinWear?.tiles ?? materials.surfaceStudy?.rubber ?? materials.floor} />
        {age && <DustRim at={[0, 0.00055, 0]} size={[W, D]} rotation={[-Math.PI / 2, 0, 0]} age={age} />}
        <Box at={[0, H + WALL_DEPTH / 2, 0]} size={[W, WALL_DEPTH, D]} material={materials.residential?.ceiling ?? materials.ceiling} />
        {materials.residential && <CarVent geometry={materials.residential.grille} backing={materials.black} metal={materials.residential.vent} />}
        <Box at={[0, H / 2, D / 2 + WALL_DEPTH / 2]} size={[W, H, WALL_DEPTH]} uvOrigin={[0, H / 2, 0]} material={materials.cabinWear?.rear ?? materials.lowerSteel} />
        <Box at={[0, 0.036, D / 2 - 0.007]} size={[W, 0.072, 0.014]} material={materials.darkTrim} />
        <SideWall side={-1} materials={materials} detail={detail} aged={aged} fittedFrame={mirrorFrame} />
        <SideWall side={1} materials={materials} detail={detail} aged={aged} fittedFrame={mirrorFrame} />
        <Bulkhead materials={materials} detail={detail} actual={!reflection} />
        <CarDoors pose={duel || !reflection ? pose : undefined}
          reflected={!!reflection} revealMarks={duel} materials={materials} detail={detail} age={age} />
        <CarPanel materials={materials} detail={detail} display={display} labels={labels} ledOn={props.ledOn} litButtons={props.litButtons}
          flipped={flipped} aged={aged} activeSeconds={props.activeSeconds} floorChangedAt={props.floorChangedAt} onOpenButton={reflection ? undefined : props.onOpenButton} />
        <Rail at={[0, RAIL.y, D / 2 - RAIL.offset]} length={1.36} across materials={materials} detail={detail} aged={aged} />
        <Fluorescent at={[-0.33, H - 0.026, 0]} length={0.95} material={materials.liner} diffuser={materials.residential?.sheets.diffuser} warmth="#e0e7dc" intensity={23} cabin={doorway.cabin} />
        <Fluorescent at={[0.33, H - 0.026, 0]} length={0.95} material={materials.liner} diffuser={materials.residential?.sheets.diffuser} warmth="#e0e7dc" intensity={23} cabin={doorway.cabin} />
        {duel && <Doorway light={doorway} reflected={!!reflection} />}
        {props.renderHand?.(reflection)}
      </>
    )
  }

  return (
    <group name="elevator-space">
      <Environment resolution={128} environmentIntensity={1.2}>
        <Lightformer position={[0, 4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[3.5, 6, 1]} intensity={1.8} color="#e5eddb" />
        <Lightformer position={[-3, 1.1, 1]} rotation={[0, -Math.PI / 2, 0]} scale={[1.5, 2, 1]} intensity={0.56} color="#b1bca9" />
        <Lightformer position={[2, 1, -2]} rotation={[0, Math.PI * 0.73, 0]} scale={[3.4, 2, 1]} intensity={0.41} color="#a7b7b9" />
      </Environment>
      <hemisphereLight args={['#dbe6d7', '#626458', 1.94]} />
      <group name="actual-car">{room(null)}</group>
      {([-1, 1] as const).map((side) => {
        const count = side === -1 ? copies.left : copies.right
        return (
          <group key={side} name={side === -1 ? 'left-mirror' : 'right-mirror'}>
            {props.corridor !== false && <HideMirrorScenery rooms={count} side={side} openGallery={!duel && side === 1 && !!materials.residential} />}
            {Array.from({ length: count }, (_, i) => {
              const copy = i + 1
              const flipped = copy % 2 === 1
              return (
                <group key={copy} name={`mirror-copy-${copy}`}>
                  <MirrorPane x={side * W * (i + 0.5)} side={side} first={i === 0}
                    finished={finishedMirrors} contact={props.duelMirror && side === -1 && i === 0} redFill={light.fill} materials={materials} detail={detail} age={age} />
                  <group position={[side * W * copy, 0, 0]} scale={[flipped ? -1 : 1, 1, 1]}>
                    {room({ side, copy }, flipped)}
                  </group>
                </group>
              )
            })}
            <MirrorPane x={side * W * (count + 0.5)} side={side} end materials={materials} detail={detail} />
          </group>
        )
      })}
      {!duel && props.corridor !== false && <>
        <Landing materials={materials} detail={detail} stairs={!!materials.residential && !props.renderLandingEnd} />
        {props.landingNotice}
        {props.renderLandingEnd?.(materials)}
        <CallPlate materials={materials} detail={detail} lit={props.callLit} onCall={props.onCall} />
      </>}
    </group>
  )
}
