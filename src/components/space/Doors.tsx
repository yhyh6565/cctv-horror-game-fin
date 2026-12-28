import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { CAR_LEAF_CENTER as LEAF_CENTER, CAR_LEAF_WIDTH as LEAF_W, CORRIDOR,
  DOOR, DOOR_MOVE_S, DOOR_STAGES, NORMAL_DOOR_MOVE_S, ROOM, type DoorStage } from './layout'
import { Box, type SpaceMaterials } from './surfaces'
import { SurfaceDetail, type AgeDetails, type SurfaceDetails } from './details'
import { fitDoorAtlasUV } from './horrorWear'

export interface MirrorLight {
  shaft: number
  spill: number
  fill: number
}

export type DuelDoorStage = Exclude<DoorStage, 4>

const FRONT_Z = -ROOM.D / 2
const DOOR_Z = (FRONT_Z + CORRIDOR.landingZ) / 2
const THRESHOLD_DEPTH = FRONT_Z - CORRIDOR.landingZ
const REVEAL_WIDTH = 0.026
const EDGE_CENTER = LEAF_W / 2 - 0.0035
const EDGE_SIZE: [number, number, number] = [0.006, DOOR.height - 0.004, DOOR.panelThickness + 0.0006]
const GROOVE_WIDTH = 0.0042
const GROOVE_DEPTH = 0.003
const SILL_EDGES = [-THRESHOLD_DEPTH / 2, -0.023, 0, 0.023, THRESHOLD_DEPTH / 2]
const GASKET_WIDTH = 0.006
const GASKET_INSET = 0.0008
const MARK_REVEAL_GAP = 0.045
const LEAF_AT: [number, number, number] = [0, DOOR.height / 2, DOOR_Z]
const LEAF_SIZE: [number, number, number] = [LEAF_W, DOOR.height, DOOR.panelThickness]
const CLOSED_DOOR = { current: { gap: 0, offset: LEAF_CENTER } }

// eslint-disable-next-line react-refresh/only-export-components -- One frame driver supplies every door copy.
export function useDoorMotion(gap: number, stage: DuelDoorStage | undefined, snap: boolean, now?: () => number, changedAt?: number, from?: number) {
  const duel = stage !== undefined
  const initial = from ?? gap
  const pose = useRef({ gap: initial, offset: LEAF_CENTER + initial / 2 })
  const travel = useRef({ from: initial, target: gap, duel, seconds: duel ? DOOR_MOVE_S : NORMAL_DOOR_MOVE_S, changedAt })
  useFrame(({ clock }, delta) => {
    const movement = travel.current
    if (gap !== movement.target || from !== undefined && changedAt !== movement.changedAt) {
      movement.from = from ?? pose.current.gap
      movement.changedAt = changedAt
      movement.target = gap
      movement.duel = duel
      movement.seconds = 0
    }
    // Keep the timing of a move when only the door mode changes.
    const duration = movement.duel ? DOOR_MOVE_S : NORMAL_DOOR_MOVE_S
    const time = now?.() ?? clock.elapsedTime
    movement.seconds = Math.min(changedAt === undefined ? movement.seconds + delta : Math.max(0, time - changedAt), duration)
    const progress = snap ? 1 : movement.seconds / duration
    const curve = movement.duel
      ? progress + 0.055 * Math.sin(progress * Math.PI * 7) * (1 - progress)
      : progress * progress * (3 - 2 * progress)
    pose.current.gap = THREE.MathUtils.lerp(movement.from, gap, THREE.MathUtils.clamp(curve, 0, 1))
    const shake = progress === 1 || stage === undefined ? 0
      : DOOR_STAGES[stage].jitter * Math.sin(time * 41) * Math.sin(time * 17.3)
    pose.current.offset = LEAF_CENTER + Math.max(0, pose.current.gap / 2 + shake)
  }, -1)
  return pose
}

function LeafSurface({ leaf, materials }: { leaf: 0 | 1; materials: SpaceMaterials }) {
  const worn = materials.contactWear?.door
  const paintedExterior = !!materials.residential
  const geometry = useMemo(() => {
    if (!worn) return null
    const box = new RoundedBoxGeometry(...LEAF_SIZE, 1, 0.0018)
    fitDoorAtlasUV(box, leaf, ...LEAF_SIZE, paintedExterior)
    return box
  }, [leaf, worn, paintedExterior])
  useEffect(() => () => geometry?.dispose(), [geometry])
  if (!geometry || !worn) return <Box at={LEAF_AT} size={LEAF_SIZE} material={materials.steel} />
  return <mesh name="worn-inner-leaf" position={LEAF_AT} geometry={geometry} material={worn} />
}

function foldMarkOntoLeaf(side: -1 | 1) {
  const edge = side * LEAF_W / 2
  const face = DOOR_Z + DOOR.panelThickness / 2 + 0.0011
  const depth = 0.023
  const reach = 0.024
  const bottom = side > 0 ? 1.22 : 1.17
  const top = bottom + 0.17
  const corner = depth / (depth + reach)
  const returnX = edge + side * 0.0009
  const outside = edge - side * reach
  const vMin = side > 0 ? 0.5 : 0
  const vMax = vMin + 0.5
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    returnX, bottom, face - depth, returnX, bottom, face,
    returnX, top, face, returnX, top, face - depth,
    returnX, bottom, face, outside, bottom, face,
    outside, top, face, returnX, top, face,
  ], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([
    0, vMin, corner, vMin, corner, vMax, 0, vMax,
    corner, vMin, 1, vMin, 1, vMax, corner, vMax,
  ], 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
  geometry.computeVertexNormals()
  return geometry
}

export function CarDoors({
  pose = CLOSED_DOOR, materials, reflected, revealMarks, detail, age,
}: {
  pose?: typeof CLOSED_DOOR
  materials: SpaceMaterials
  reflected: boolean
  revealMarks: boolean
  detail: SurfaceDetails
  age?: AgeDetails | null
}) {
  const left = useRef<THREE.Group>(null)
  const right = useRef<THREE.Group>(null)
  const leftMark = useRef<THREE.Mesh>(null)
  const rightMark = useRef<THREE.Mesh>(null)
  const marks = useMemo(() => revealMarks && age ? [foldMarkOntoLeaf(1), foldMarkOntoLeaf(-1)] : null,
    [revealMarks, age])
  useEffect(() => () => marks?.forEach((mark) => mark.dispose()), [marks])
  useFrame(() => {
    const { gap, offset } = pose.current
    if (left.current) left.current.position.x = -offset
    if (right.current) right.current.position.x = offset
    const exposed = gap >= MARK_REVEAL_GAP
    if (leftMark.current) leftMark.current.visible = exposed
    if (rightMark.current) rightMark.current.visible = exposed
  })
  return (
    <group name={reflected ? 'mirror-door' : 'actual-door'}>
      <group ref={left} name="left-leaf" position={[-pose.current.offset, 0, 0]}>
        <LeafSurface leaf={0} materials={materials} />
        <Box at={[EDGE_CENTER, DOOR.height / 2, DOOR_Z]} size={EDGE_SIZE} material={materials.darkTrim} />
        {marks && age && <mesh name="leaf-finger-marks" ref={leftMark} geometry={marks[0]} material={age.fingers} visible={pose.current.gap >= MARK_REVEAL_GAP} />}
      </group>
      <group ref={right} name="right-leaf" position={[pose.current.offset, 0, 0]}>
        <LeafSurface leaf={1} materials={materials} />
        <Box at={[-EDGE_CENTER, DOOR.height / 2, DOOR_Z]} size={EDGE_SIZE} material={materials.darkTrim} />
        {marks && age && <mesh name="leaf-finger-marks" ref={rightMark} geometry={marks[1]} material={age.fingers} visible={pose.current.gap >= MARK_REVEAL_GAP} />}
      </group>
      <Box at={[0, -0.024 - GROOVE_DEPTH / 2, DOOR_Z]} size={[DOOR.width, 0.048 - GROOVE_DEPTH, THRESHOLD_DEPTH]}
        material={materials.darkTrim} />
      {age && <SurfaceDetail at={[0, -GROOVE_DEPTH + 0.0004, DOOR_Z]} size={[DOOR.width, THRESHOLD_DEPTH]}
        rotation={[-Math.PI / 2, 0, 0]} material={age.grooves} />}
      {SILL_EDGES.slice(0, -1).map((edge, i) => {
        const min = edge + (i > 0 ? GROOVE_WIDTH / 2 : 0)
        const max = SILL_EDGES[i + 1] - (i < SILL_EDGES.length - 2 ? GROOVE_WIDTH / 2 : 0)
        return (
          <Box key={edge} at={[0, -GROOVE_DEPTH / 2, DOOR_Z + (min + max) / 2]}
            size={[DOOR.width, GROOVE_DEPTH, max - min]} uvOrigin={[0, 0, (min + max) / 2]} material={materials.residential?.sill ?? materials.surfaceStudy?.rail ?? materials.lowerSteel} />
        )
      })}
      <SurfaceDetail at={[0, 0.0006, DOOR_Z]} size={[DOOR.width * 0.78, THRESHOLD_DEPTH * 0.92]}
        rotation={[-Math.PI / 2, 0, 0]} material={detail.scuff} />
      <SurfaceDetail at={[0, DOOR.height / 2, FRONT_Z + 0.001]}
        size={[DOOR.width + REVEAL_WIDTH * 2 + 0.023, DOOR.height + 0.065]}
        material={detail.rim} />
      {[-1, 1].map((side) => (
        <group key={side}>
          <Box at={[side * (DOOR.width / 2 + REVEAL_WIDTH / 2), DOOR.height / 2, DOOR_Z]}
            radius={0.0022} size={[REVEAL_WIDTH, DOOR.height, THRESHOLD_DEPTH + 0.016]}
            uvOrigin={[side * (DOOR.width + REVEAL_WIDTH) / 2, DOOR.height / 2, 0]} material={materials.residential?.fascia ?? materials.trim} />
          <Box at={[side * (DOOR.width / 2 + GASKET_INSET + GASKET_WIDTH / 2), DOOR.height / 2, FRONT_Z + 0.007]}
            size={[GASKET_WIDTH, DOOR.height, 0.005]} material={materials.darkTrim} />
          <SurfaceDetail at={[side * (DOOR.width / 2 + 0.014), 0.96, FRONT_Z + 0.009]}
            size={[0.022, 0.43]} material={detail.scuff} />
        </group>
      ))}
      <Box at={[0, DOOR.height + REVEAL_WIDTH / 2, DOOR_Z]}
        radius={0.0022} size={[DOOR.width + REVEAL_WIDTH * 2, REVEAL_WIDTH, THRESHOLD_DEPTH + 0.016]}
        uvOrigin={[0, DOOR.height + REVEAL_WIDTH / 2, 0]} material={materials.residential?.fascia ?? materials.trim} />
    </group>
  )
}
