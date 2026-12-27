import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { DuelDoorStage, MirrorLight } from './Doors'
import { CAR_LEAF_CENTER, CAR_LEAF_WIDTH, CORRIDOR, DOOR, DOOR_STAGES, ROOM } from './layout'

const WIDTH = DOOR.width + 0.22
const HEIGHT = 2.24
const BASE = -0.012
const RAIL_DEPTH = -ROOM.D / 2 - CORRIDOR.landingZ
const DOOR_FACE = RAIL_DEPTH / 2 + DOOR.panelThickness / 2
const LEAF_WASH_WIDTH = 0.218
const STAGE_THREE_GAP = DOOR_STAGES[3].gap

export interface CabinLighting {
  white: number
  red: number
}

// PRD §19-15 tuning. Each row is a fixed fixture's on/off intervals in seconds.
const CYCLE_SECONDS = 9.6
const FIXTURES = {
  near: [[0.72, 1.98], [4.49, 5.11], [7.40, 8.67]],
  middle: [[1.50, 2.74], [4.92, 6.23]],
  far: [[0.38, 1.35], [3.17, 4.22], [7.88, 9.12]],
} as const
const RESULT_LIGHT = {
  nearOn: 1.72, nearOff: 4.92, cabinOn: 2.19, cabinFull: 2.36, cabinHold: 2.86, cabinWhite: 3.30,
}
const WHITE_FLUTTER = [[0.81, 1.07], [3.21, 3.41], [6.09, 6.43], [8.72, 8.90]] as const

const vertexShader = /* glsl */ `
  attribute float leafSide;
  uniform float leafTravel;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vLeafSide;
  varying float vLeafInset;

  void main() {
    vPosition = position + vec3(leafSide * leafTravel, 0.0, 0.0);
    vNormal = normal;
    vLeafSide = leafSide;
    vLeafInset = abs(position.x);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPosition, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vLeafSide;
  varying float vLeafInset;
  uniform float opening;
  uniform float slit;
  uniform float nearLight;
  uniform float middleLight;
  uniform float farLight;
  uniform float spillLight;
  uniform float cabinWhite;
  uniform sampler2D concrete;

  float pool(vec3 p, vec3 center, vec3 scale) {
    vec3 distanceToCenter = (p - center) * scale;
    return exp(-dot(distanceToCenter, distanceToCenter));
  }

  #ifndef DOOR_SPILL
  float seam(vec2 p, vec2 start, vec2 end) {
    vec2 direction = end - start;
    vec2 nearest = start + direction * clamp(dot(p - start, direction) / dot(direction, direction), 0.0, 1.0);
    return 1.0 - smoothstep(0.00065, 0.00180, length(p - nearest));
  }

  vec3 threshold(vec3 p, float grain) {
    float width = opening * 0.37 + 0.035 + p.z * 0.26;
    float aperture = 1.0 - smoothstep(width * 0.37, width, abs(p.x + 0.028 + p.z * 0.20));
    float litDepth = 1.0 - smoothstep(0.015, 0.24, p.z);
    vec2 floor = p.xz;
    float edge = 0.010 - p.z * 0.49 + 0.022 * sin(p.z * 43.0) + 0.026 * (grain - 1.0);
    float blackening = 1.0 - smoothstep(-0.011, 0.018, floor.x - edge);
    float cracks = max(
      max(seam(floor, vec2(-0.074, 0.032), vec2(-0.034, 0.052)),
          seam(floor, vec2(-0.034, 0.052), vec2(-0.008, 0.041))),
      max(seam(floor, vec2(-0.034, 0.052), vec2(-0.026, 0.085)),
          max(seam(floor, vec2(-0.052, 0.105), vec2(-0.021, 0.122)),
              seam(floor, vec2(-0.021, 0.122), vec2(0.001, 0.103)))));
    float intact = (1.0 - blackening * 0.83) * (1.0 - cracks * 0.86);
    return vec3(0.155, 0.150, 0.135) * (0.13 + 0.87 * intact) * aperture * litDepth * grain * cabinWhite;
  }
  #endif

  void main() {
    // All copies sample the same surfaces in their own mirrored car coordinates.
    vec3 p = vec3(vPosition.xy, -vPosition.z);

  #ifdef DOOR_SPILL
    float intensity;
    if (abs(vLeafSide) > 0.5) {
      float edge = 1.0 - smoothstep(0.014, 0.19, vLeafInset);
      float brush = pool(p, vec3(p.x, 0.42 - p.x * 0.24, p.z), vec3(1.0, 2.95, 1.0));
      float trace = pool(p, vec3(p.x, 0.73, p.z), vec3(1.0, 4.8, 1.0));
      intensity = spillLight * edge * brush * 0.27 + slit * step(vLeafSide, 0.0) * edge * trace * 0.095;
    } else if (vNormal.y > 0.5) {
      float distanceIn = max(0.0, -p.z);
      float halfWidth = opening * 0.33 + 0.065 + distanceIn * 0.37;
      float edge = 1.0 - smoothstep(halfWidth * 0.21, halfWidth, abs(p.x + 0.027));
      intensity = spillLight * edge * exp(-11.0 * distanceIn * distanceIn - 2.1 * distanceIn)
        * (1.0 - smoothstep(0.29, 0.43, distanceIn)) * 0.43;
    } else {
      float height = pool(p, vec3(p.x, 0.36 - 0.08 * sign(p.x), -0.038), vec3(1.0, 2.5, 13.0));
      intensity = spillLight * height * (p.x < 0.0 ? 0.19 : 0.14);
    }
    if (intensity < 0.002) discard;
    gl_FragColor = vec4(0.63, 0.022, 0.092, intensity);
  #else
    vec2 surfaceUv = abs(vNormal.x) > 0.5 ? p.zy : (abs(vNormal.y) > 0.5 ? p.xz : p.xy);
    float grain = 0.70 + 0.70 * texture2D(concrete, surfaceUv * 1.26).r;
    // The box faces away from its interior; the floor normal points down.
    vec3 whiteSpill = vNormal.y < -0.5 && p.z < 0.26 ? threshold(p, grain) : vec3(0.0);
    float nearWash = nearLight * pool(p, vec3(-0.18, 0.16, 0.32), vec3(1.37, 1.61, 2.65));
    float middleWash = middleLight * pool(p, vec3(0.38, 0.74, 0.95), vec3(1.37, 1.49, 1.81));
    float farWash = farLight * pool(p, vec3(-0.34, 0.73, 2.07), vec3(1.38, 1.21, 2.24));
    // Reflected light on the side wall remains visible from the oblique mirror aperture.
    if (abs(vNormal.x) > 0.5) {
      farWash += farLight * 0.20 * pool(p, vec3(p.x, 1.48, 0.93), vec3(1.0, 2.44, 1.27));
    }
    float red = (nearWash + middleWash + farWash) * grain;
    gl_FragColor = vec4(vec3(0.00035, 0.00034, 0.00042) + whiteSpill + vec3(0.29, 0.009, 0.032) * red, 1.0);
  #endif

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function fluorescent(t: number, windows: readonly (readonly [number, number])[]) {
  for (const [start, end] of windows) {
    const age = t - start
    if (age < 0 || t >= end) continue
    if (age < 0.045) return 0.32
    if (age < 0.085) return 0.08
    if (age < 0.132) return 0.66
    if (age < 0.172) return 0.23
    if (age < 0.210) return 0.82
    return 1
  }
  return 0
}

const RESULT_NEAR = [[RESULT_LIGHT.nearOn, RESULT_LIGHT.nearOff]] as const

// eslint-disable-next-line react-refresh/only-export-components -- One clock and one pair of materials for all doorways.
export function useDoorwayLighting(
  motion: RefObject<{ gap: number; offset: number }>,
  stage: DuelDoorStage,
  light: MirrorLight,
  concrete: THREE.Texture | null,
  activeSeconds?: () => number,
  changedAt?: number,
  flutterSince?: number,
) {
  const timeline = useRef({ stage, startedAt: -1 })
  const cabin = useRef<CabinLighting>({ white: 1, red: 0 })
  const visual = useMemo(() => {
    const passage = new THREE.BoxGeometry(WIDTH, HEIGHT, DOOR.voidDepth)
      .translate(0, BASE + HEIGHT / 2, -DOOR.voidDepth / 2)
    const surfaces = [
      new THREE.PlaneGeometry(DOOR.width - 0.026, 0.475).rotateX(-Math.PI / 2).translate(0, 0.0022, 0.1845),
      new THREE.PlaneGeometry(RAIL_DEPTH + 0.023, 1.04).rotateY(Math.PI / 2).translate(-0.447, 0.52, RAIL_DEPTH / 2),
      new THREE.PlaneGeometry(RAIL_DEPTH + 0.023, 1.04).rotateY(-Math.PI / 2).translate(0.447, 0.52, RAIL_DEPTH / 2),
      ...([-1, 1] as const).map(side => new THREE.PlaneGeometry(LEAF_WASH_WIDTH, 1.57)
        .translate(side * (CAR_LEAF_CENTER - CAR_LEAF_WIDTH / 2 + LEAF_WASH_WIDTH / 2), 0.79, DOOR_FACE + 0.0015)),
    ]
    const noLeafSide = new Float32Array(4)
    passage.setAttribute('leafSide', new THREE.BufferAttribute(new Float32Array(passage.attributes.position.count), 1))
    surfaces.forEach((surface, i) => surface.setAttribute('leafSide', new THREE.BufferAttribute(
      i < 3 ? noLeafSide : new Float32Array(4).fill(i === 3 ? -1 : 1), 1,
    )))
    const wash = mergeGeometries(surfaces)!
    surfaces.forEach(surface => surface.dispose())
    const uniforms = {
      leafTravel: { value: 0 }, opening: { value: 0 }, stageAge: { value: 0 },
      slit: { value: 0 }, nearLight: { value: 0 }, middleLight: { value: 0 },
      farLight: { value: 0 }, spillLight: { value: 0 }, concrete: { value: concrete },
      cabinWhite: { value: 1 },
    }
    const receiving = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, side: THREE.BackSide, visible: false,
    })
    const spill = new THREE.ShaderMaterial({
      defines: { DOOR_SPILL: 1 }, vertexShader, fragmentShader, uniforms,
      visible: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    return { passage, wash, receiving, spill, uniforms, cabin }
  }, [concrete])

  const activeVisual = useRef<typeof visual | null>(null)
  useEffect(() => {
    activeVisual.current = visual
    return () => {
      activeVisual.current = null
      visual.passage.dispose()
      visual.wash.dispose()
      visual.receiving.dispose()
      visual.spill.dispose()
    }
  }, [visual])

  useFrame(({ clock }) => {
    const active = activeVisual.current
    if (!active) return
    const now = activeSeconds?.() ?? clock.elapsedTime
    const { uniforms } = active
    // The leaf offset already includes the same animated shake and clamp as the meshes.
    const leafTravel = motion.current.offset - CAR_LEAF_CENTER
    const open = leafTravel > 0
    const opening = THREE.MathUtils.clamp(motion.current.gap / STAGE_THREE_GAP, 0, 1)
    uniforms.leafTravel.value = leafTravel
    uniforms.opening.value = opening
    active.receiving.visible = open
    const stageChanged = stage !== timeline.current.stage || timeline.current.startedAt < 0
    if (stageChanged) timeline.current = { stage, startedAt: changedAt ?? now }
    // The third opening owns this cue through the stop at 13, including the next lamp cycle.
    const age = Math.max(0, now - timeline.current.startedAt)
    const result = stage === 3
    const { cabinOn, cabinFull, cabinHold, cabinWhite } = RESULT_LIGHT
    const red = result && light.shaft > 0
      ? THREE.MathUtils.smoothstep(age, cabinOn, cabinFull) * (1 - THREE.MathUtils.smoothstep(age, cabinHold, cabinWhite))
      : 0
    const flicker = flutterSince !== undefined
      ? fluorescent((now - flutterSince) % CYCLE_SECONDS, WHITE_FLUTTER) : 0
    cabin.current.white = 1 - flicker * 0.16
    cabin.current.red = red
    uniforms.cabinWhite.value = cabin.current.white * (1 - red * 0.77)
    if (stage === 0) {
      if (stageChanged) {
        uniforms.stageAge.value = 0
        uniforms.slit.value = 0
        uniforms.nearLight.value = 0
        uniforms.middleLight.value = 0
        uniforms.farLight.value = 0
        uniforms.spillLight.value = 0
        active.spill.visible = false
      }
      return
    }
    uniforms.stageAge.value = age
    const cueActive = result && age < RESULT_LIGHT.nearOff
    const t = (result ? Math.max(0, age - RESULT_LIGHT.nearOff) : age) % CYCLE_SECONDS
    const far = cueActive ? 0 : fluorescent(t, FIXTURES.far)
    const near = cueActive ? fluorescent(age, RESULT_NEAR) : fluorescent(t, FIXTURES.near)
    const middle = cueActive ? 0 : fluorescent(t, FIXTURES.middle)
    uniforms.slit.value = stage === 1 ? far * light.shaft : 0
    uniforms.farLight.value = far * light.shaft
    uniforms.middleLight.value = stage >= 2 ? middle * light.shaft * 0.86 : 0
    uniforms.nearLight.value = stage >= 2 ? near * light.shaft * (stage === 2 ? 0.58 : 1) : 0
    const spillReach = cueActive ? THREE.MathUtils.smoothstep(age, RESULT_LIGHT.nearOn, RESULT_LIGHT.nearOn + 0.28) : 1
    uniforms.spillLight.value = stage === 3 ? near * light.shaft * light.spill * opening * spillReach : 0
    active.spill.visible = open && (uniforms.slit.value > 0 || uniforms.spillLight.value > 0)
  }, -0.5)
  return visual
}

export function Doorway({ light, reflected }: {
  light: ReturnType<typeof useDoorwayLighting>
  reflected: boolean
}) {
  // The owning hook disposes these shared resources after the scene unmounts.
  return (
    <group name={reflected ? 'mirror-shaft' : 'actual-shaft'} position={[0, 0, CORRIDOR.landingZ]} dispose={null}>
      <mesh name="doorway-interior" geometry={light.passage} material={light.receiving} />
      <mesh name="doorway-spill" geometry={light.wash} material={light.spill} />
    </group>
  )
}
