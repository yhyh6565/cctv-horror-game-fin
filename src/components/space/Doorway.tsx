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
const CYCLE_SECONDS = 7.8
const STAGE_THREE_GAP = DOOR_STAGES[3].gap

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
  uniform sampler2D concrete;

  float pool(vec3 p, vec3 center, vec3 scale) {
    vec3 distanceToCenter = (p - center) * scale;
    return exp(-dot(distanceToCenter, distanceToCenter));
  }

  void main() {
    // All copies sample the same surfaces in their own mirrored car coordinates.
    vec3 p = vec3(vPosition.xy, -vPosition.z);

  #ifdef DOOR_SPILL
    float intensity;
    if (abs(vLeafSide) > 0.5) {
      float edge = 1.0 - smoothstep(0.014, 0.19, vLeafInset);
      float brush = pool(p, vec3(p.x, 0.42 - p.x * 0.24, p.z), vec3(1.0, 2.95, 1.0));
      float thinEdge = 1.0 - smoothstep(0.002, 0.011, vLeafInset);
      float trace = pool(p, vec3(p.x, 0.73, p.z), vec3(1.0, 4.8, 1.0));
      intensity = spillLight * edge * brush * 0.38
        + slit * step(vLeafSide, 0.0) * thinEdge * trace * 1.42;
    } else if (vNormal.y > 0.5) {
      float distanceIn = max(0.0, -p.z);
      float halfWidth = opening * 0.33 + 0.065 + distanceIn * 0.37;
      float edge = 1.0 - smoothstep(halfWidth * 0.21, halfWidth, abs(p.x + 0.027));
      intensity = spillLight * edge * exp(-11.0 * distanceIn * distanceIn - 2.1 * distanceIn)
        * (1.0 - smoothstep(0.29, 0.43, distanceIn)) * 0.43;
    } else {
      float height = pool(p, vec3(p.x, 0.36 - 0.08 * sign(p.x), -0.038), vec3(1.0, 2.5, 13.0));
      intensity = spillLight * height * (p.x < 0.0 ? 0.37 : 0.26);
    }
    if (intensity < 0.002) discard;
    gl_FragColor = vec4(0.61, 0.094, 0.037, intensity);
  #else
    vec2 surfaceUv = abs(vNormal.x) > 0.5 ? p.zy : (abs(vNormal.y) > 0.5 ? p.xz : p.xy);
    float grain = 0.70 + 0.70 * texture2D(concrete, surfaceUv * 1.26).r;
    float depthFade = exp(-max(0.0, p.z) * 1.02);
    float floorEdge = abs(vNormal.x) > 0.5 ? smoothstep(0.012, 0.13, p.y) : 1.0;
    vec3 darkConcrete = vec3(0.012, 0.014, 0.012) * grain * depthFade * floorEdge;
    float nearWash = nearLight * pool(p, vec3(-0.35, 0.24, 0.37), vec3(1.87, 2.28, 2.0));
    float middleWash = middleLight * pool(p, vec3(0.26, 0.42, 1.30), vec3(1.96, 1.91, 1.82));
    float farWash = farLight * pool(p, vec3(-0.22, 0.39, 2.21), vec3(1.98, 2.04, 1.95));
    vec3 reflectedRed = vec3(0.30, 0.049, 0.022) * (nearWash + middleWash + farWash) * grain;
    gl_FragColor = vec4(darkConcrete + reflectedRed, 1.0);
  #endif

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

function pulse(t: number, start: number, end: number) {
  const span = end - start
  return THREE.MathUtils.smoothstep(t, start, start + span * 0.30)
    * (1 - THREE.MathUtils.smoothstep(t, start + span * 0.55, end))
}

// eslint-disable-next-line react-refresh/only-export-components -- One clock and one pair of materials for all doorways.
export function useDoorwayLighting(
  motion: RefObject<{ gap: number; offset: number }>,
  stage: DuelDoorStage,
  light: MirrorLight,
  concrete: THREE.Texture | null,
  activeSeconds?: () => number,
  changedAt?: number,
) {
  const timeline = useRef({ stage, startedAt: -1 })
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
    }
    const receiving = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, side: THREE.BackSide, visible: false,
    })
    const spill = new THREE.ShaderMaterial({
      defines: { DOOR_SPILL: 1 }, vertexShader, fragmentShader, uniforms,
      visible: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    return { passage, wash, receiving, spill, uniforms }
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
    active.receiving.visible = open
    const stageChanged = stage !== timeline.current.stage || timeline.current.startedAt < 0
    if (stageChanged) timeline.current = { stage, startedAt: changedAt ?? now }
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
    const age = uniforms.stageAge.value = now - timeline.current.startedAt
    const t = age % CYCLE_SECONDS
    const opening = THREE.MathUtils.clamp(motion.current.gap / STAGE_THREE_GAP, 0, 1)
    const openingFactor = THREE.MathUtils.smoothstep(opening, 0.04, 0.34)
    const wider = stage >= 2 ? light.shaft * openingFactor : 0
    const nearSweep = stage === 3
      ? pulse(t, 0.93, 2.44) + 0.84 * pulse(t, 4.28, 5.78) + 0.58 * pulse(t, 6.29, 7.65)
      : 0.72 * pulse(t, 0.37, 1.49) + 0.61 * pulse(t, 4.13, 5.31)
    uniforms.leafTravel.value = leafTravel
    uniforms.opening.value = opening
    uniforms.slit.value = stage === 1
      ? light.shaft * pulse(age, 0.62, 1.89) * THREE.MathUtils.smoothstep(motion.current.gap, 0, 0.004)
      : 0
    uniforms.nearLight.value = wider * nearSweep
    uniforms.middleLight.value = wider * (0.66 * pulse(t, 1.46, 3.14) + 0.45 * pulse(t, 5.58, 6.89))
    uniforms.farLight.value = wider * (0.46 * pulse(t, 2.70, 4.04) + 0.54 * pulse(t, 6.31, 7.63))
    uniforms.spillLight.value = stage === 3 ? wider * nearSweep * light.spill * opening : 0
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
