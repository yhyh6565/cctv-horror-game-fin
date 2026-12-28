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
  #ifdef SUMP_FINISH
  attribute float pipeFinish;
  #endif
  uniform float leafTravel;
  varying vec3 vPosition;
  varying vec3 vNormal;
  varying float vLeafSide;
  varying float vLeafInset;
  #ifdef SUMP_FINISH
  varying float vPipe;
  varying vec3 vTowardEye;
  #endif

  void main() {
    vPosition = position + vec3(leafSide * leafTravel, 0.0, 0.0);
    #ifdef SUMP_FINISH
    vPipe = pipeFinish;
    vec3 world = (modelMatrix * vec4(vPosition, 1.0)).xyz;
    vTowardEye = transpose(mat3(modelMatrix)) * (cameraPosition - world);
    #endif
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
  #ifdef SUMP_FINISH
  varying float vPipe;
  varying vec3 vTowardEye;
  #endif
  uniform float opening;
  uniform float slit;
  uniform float nearLight;
  uniform float middleLight;
  uniform float farLight;
  uniform float spillLight;
  uniform float cabinWhite;
  uniform sampler2D concrete;
  #ifdef SUMP_FINISH
  uniform sampler2D sump;
  #endif
  uniform vec2 concreteRepeat;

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
    // Project the existing concrete at its published tile size. The floor and
    // wall meet at a recessed joint, visible only where a fixture reaches it.
    vec3 aggregate = texture2D(concrete, surfaceUv * concreteRepeat).rgb;
    float value = dot(aggregate, vec3(0.2126, 0.7152, 0.0722));
    float grain = clamp(0.98 + 3.1 * (value - 0.48), 0.63, 1.32);
    float jointDistance = abs(vNormal.x) > 0.5 ? p.y - (${BASE})
      : ${WIDTH / 2} - abs(p.x);
    float joint = mix(0.49, 1.0, smoothstep(0.0, 0.038, jointDistance));
    // A shallow construction joint between the three concrete bays gives
    // the red wash a depth cue. It has no emission of its own.
    float bay = ${(DOOR.voidDepth / 3).toFixed(3)};
    float jointZ = min(abs(p.z - bay), abs(p.z - 2.0 * bay));
    float recess = mix(0.57, 1.0, smoothstep(0.001, 0.0045, jointZ));
    float surfaceResponse = grain * joint * recess * (vNormal.y < -0.5 ? 0.84 : 1.0);
    // The box faces away from its interior; the floor normal points down.
    vec3 whiteSpill = vNormal.y < -0.5 && p.z < 0.26 ? threshold(p, grain) : vec3(0.0);
    float nearWash = nearLight * pool(p, vec3(-0.18, 0.16, 0.32), vec3(1.37, 1.61, 2.65));
    float middleWash = middleLight * pool(p, vec3(0.38, 0.74, 0.95), vec3(1.37, 1.49, 1.81));
    float farWash = farLight * pool(p, vec3(-0.34, 0.73, 2.07), vec3(1.38, 1.21, 2.24));
    // Reflected light on the side wall remains visible from the oblique mirror aperture.
    if (abs(vNormal.x) > 0.5) {
      farWash += farLight * 0.20 * pool(p, vec3(p.x, 1.48, 0.93), vec3(1.0, 2.44, 1.27));
    }
    float red = (nearWash + middleWash + farWash) * surfaceResponse;
    vec3 bounce = vec3(0.29, 0.009, 0.032) * red;
    #ifdef SUMP_FINISH
    if (vPipe > .5) {
      // Fixed conduits only pick up the nearby wash on the lip facing the lamp.
      vec3 outward = normalize(vec3(-vNormal.xy, vNormal.z));
      float rim = max(dot(outward, normalize(vec3(-p.x, .16-p.y, .32-p.z))), 0.);
      bounce *= (.22 + .94 * rim) * (vPipe > 1.5 ? 1.12 : .83);
      whiteSpill = vec3(0.);
    } else if (vNormal.y < -0.5) {
      vec4 floorPaint = texture2D(sump, vec2(p.x / ${WIDTH} + 0.5, clamp(p.z / 2.7, 0.0, 1.0)));
      float albedo = floorPaint.r * floorPaint.r;
      float wet = smoothstep(.08, .92, floorPaint.g);
      vec3 eye = normalize(vec3(vTowardEye.xy, -vTowardEye.z));
      // The same fixed red source catches the meniscus and reflects in standing water.
      float ripple = floorPaint.b - .5;
      vec3 filmNormal = normalize(vec3(.069 * ripple, 1., .11 * ripple));
      vec3 reflected = reflect(-eye, filmNormal);
      vec2 lamp = p.xz + reflected.xz * ((.36 - p.y) / max(.02, reflected.y));
      // A short segment of the fixture is reflected towards the camera. Tiny surface
      // undulations break its edge while the darker fractures still show through.
      vec2 nearest = vec2(clamp(lamp.x, -.21, .055), .48 + lamp.x * .18);
      vec2 delta = lamp - nearest;
      float distanceFromTube = length(delta);
      float core = 1. - smoothstep(.005, .018, distanceFromTube);
      float skirt = exp(-dot(delta, delta) * 1800.);
      float gloss = wet * (core * .85 + skirt * .24) * nearWash;
      bounce *= .14 + 2.68 * albedo;
      bounce += vec3(.90,.14,.13) * gloss;
      whiteSpill *= .23 + 2.33 * albedo;
      whiteSpill += vec3(.018,.021,.018) * wet * exp(-p.z * 13.) * cabinWhite;
    }
    #endif
    gl_FragColor = vec4(max(vec3(0.), vec3(0.00035, 0.00034, 0.00042) + whiteSpill + bounce), 1.0);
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

// The enclosing passage is drawn from its back side. Reverse the pipe faces so
// concrete and exposed hardware can stay in the same draw and use the same lights.
function serviceInterior(shell: THREE.BufferGeometry) {
  shell.setAttribute('pipeFinish', new THREE.Float32BufferAttribute(new Float32Array(shell.attributes.position.count), 1))
  const parts = [shell]
  const pipe = (x: number, y: number, start: number, end: number, radius: number, finish: number) => {
    const g = new THREE.CylinderGeometry(radius, radius, end - start, 12).rotateX(Math.PI / 2)
      .translate(x, y, -(start + end) / 2)
    const index = g.index!
    for (let i = 0; i < index.count; i += 3) {
      const b = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, b)
    }
    const n = g.attributes.normal
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
    g.setAttribute('pipeFinish', new THREE.Float32BufferAttribute(new Float32Array(n.count).fill(finish), 1))
    parts.push(g)
  }
  const side = WIDTH / 2
  pipe(side - .043, .46, .57, 2.90, .037, 1)
  pipe(side - .022, .63, .67, 2.95, .013, 1)
  pipe(-side + .033, .35, .83, 2.97, .024, 1)
  for (const z of [.67, 1.53, 2.42]) pipe(side - .043, .46, z, z + .048, .046, 2)
  const combined = mergeGeometries(parts)!
  parts.forEach(part => part.dispose())
  return combined
}

// eslint-disable-next-line react-refresh/only-export-components -- One clock and one pair of materials for all doorways.
export function useDoorwayLighting(
  motion: RefObject<{ gap: number; offset: number }>,
  stage: DuelDoorStage,
  light: MirrorLight,
  concrete: THREE.Texture | null,
  sump: THREE.Texture | undefined,
  activeSeconds?: () => number,
  changedAt?: number,
  flutterSince?: number,
) {
  const timeline = useRef({ stage, startedAt: -1 })
  const cabin = useRef<CabinLighting>({ white: 1, red: 0 })
  const visual = useMemo(() => {
    const shell = new THREE.BoxGeometry(WIDTH, HEIGHT, DOOR.voidDepth)
      .translate(0, BASE + HEIGHT / 2, -DOOR.voidDepth / 2)
    const passage = sump ? serviceInterior(shell) : shell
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
      farLight: { value: 0 }, spillLight: { value: 0 }, concrete: { value: concrete }, sump: { value: sump },
      cabinWhite: { value: 1 }, concreteRepeat: { value: concrete?.repeat ?? new THREE.Vector2(1, 1) },
    }
    const receiving = new THREE.ShaderMaterial({
      defines: sump ? { SUMP_FINISH: 1 } : {}, vertexShader, fragmentShader, uniforms, side: THREE.BackSide, visible: false,
    })
    const spill = new THREE.ShaderMaterial({
      defines: { DOOR_SPILL: 1 }, vertexShader, fragmentShader, uniforms,
      visible: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    return { passage, wash, receiving, spill, uniforms, cabin }
  }, [concrete, sump])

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
