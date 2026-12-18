// 귀신 손 재질 (YEO-2701) — 텍스처 파일 없이 셰이더로 그린다(새 자산·라이선스 없음).
// 핏기 없는 창백한 피부 + 숨구멍·잔주름 결 + 손등의 아주 옅은 핏줄 + 마디 주름·손금 + 다듬은 손톱 + 깨끗한 절단면.
// 무늬는 모두 쉬는 자세(rest) 좌표로 정하므로 손가락이 굽어도 피부에 붙어 다닌다.
// 모델 좌표: 손목 = 원점, 손가락 = +Y, 엄지 = +X, 손바닥 = +Z(손등 = -Z). tools/blender/ghost_hand.py 결과.
import * as THREE from 'three'
import { GHOST_LOOK } from './config'

/** 관절(마디) 위치·손가락 방향 — 주름을 그을 자리. GhostHand가 뼈에서 잰다 */
export interface Knuckle { pos: THREE.Vector3; dir: THREE.Vector3 }

// 손등 핏줄(모델 XY, 미터): 손가락 사이에서 손목 쪽으로 모인다. 손등 쪽 면에만 그린다
const VEINS: [number, number, number, number][] = [
  [0.011, 0.071, 0.008, 0.045], [0.008, 0.045, 0.013, 0.004],
  [-0.011, 0.068, -0.007, 0.042], [-0.007, 0.042, 0.010, 0.024],
  [-0.029, 0.060, -0.024, 0.034], [-0.024, 0.034, -0.018, 0.002],
  [-0.024, 0.034, -0.006, 0.040],
]
// 손금(모델 XY): 감정선·두뇌선·생명선. 손바닥 쪽 면에만 얕은 홈으로
const PALM_LINES: [number, number, number, number][] = [
  [-0.045, 0.060, -0.030, 0.064], [-0.030, 0.064, -0.012, 0.067], [-0.012, 0.067, 0.008, 0.072],
  [0.030, 0.057, 0.012, 0.052], [0.012, 0.052, -0.008, 0.047], [-0.008, 0.047, -0.028, 0.040],
  [0.030, 0.057, 0.022, 0.046], [0.022, 0.046, 0.018, 0.032], [0.018, 0.032, 0.017, 0.016],
]

const segList = (s: [number, number, number, number][]) =>
  s.map((v) => `vec4(${v.map((n) => n.toFixed(4)).join(',')})`).join(',')

const NOISE = /* glsl */ `
float gh_hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gh_noise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gh_hash(i), gh_hash(i + vec3(1,0,0)), f.x), mix(gh_hash(i + vec3(0,1,0)), gh_hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gh_hash(i + vec3(0,0,1)), gh_hash(i + vec3(1,0,1)), f.x), mix(gh_hash(i + vec3(0,1,1)), gh_hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float gh_segDist(vec2 p, vec4 s) {
  vec2 a = s.xy, b = s.zw, ab = b - a;
  float t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(p - a - ab * t);
}
// 높이(미터) 기울기로 법선을 기울인다(three bumpmap 방식). 화면 미분을 정규화하지 않아 기울기 = 실제 경사(해상도와 무관)
vec3 gh_perturb(vec3 surf_pos, vec3 surf_norm, float h, float faceDirection) {
  vec2 dHdxy = vec2(dFdx(h), dFdy(h));
  vec3 vSigmaX = dFdx(surf_pos); vec3 vSigmaY = dFdy(surf_pos); vec3 vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`

/** 피부(+손톱) 재질 */
export function makeSkinMaterial(knuckles: Knuckle[]): THREE.MeshPhysicalMaterial {
  const L = GHOST_LOOK
  const m = new THREE.MeshPhysicalMaterial({
    name: 'ghost_skin_look',
    color: L.skin,
    roughness: L.skinRoughness,
    specularIntensity: L.skinSpecular,
    sheen: L.sheen,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(L.skin),
  })
  const uniforms = {
    ghKnPos: { value: knuckles.map((k) => k.pos) },
    ghKnDir: { value: knuckles.map((k) => k.dir) },
    ghNail: { value: new THREE.Color(L.nail) },
    ghVein: { value: new THREE.Color(L.vein) },
    ghMottle: { value: new THREE.Color(L.mottle) },
  }
  const N = knuckles.length
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 color;
varying vec3 vRest; varying vec3 vRestN; varying float vNail;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vRest = position; vRestN = normal;
vNail = clamp((1.0 - color.r) / ${(1 - L.nailMaskTint).toFixed(4)}, 0.0, 1.0);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest; varying vec3 vRestN; varying float vNail;
uniform vec3 ghKnPos[${N}]; uniform vec3 ghKnDir[${N}];
uniform vec3 ghNail; uniform vec3 ghVein; uniform vec3 ghMottle;
const vec4 GH_VEINS[${VEINS.length}] = vec4[](${segList(VEINS)});
const vec4 GH_PALM[${PALM_LINES.length}] = vec4[](${segList(PALM_LINES)});
${NOISE}
float gh_veinMask() {
  float dorsal = smoothstep(0.25, 0.7, -vRestN.z);
  // 구불구불하게: 좌표를 저주파 잡음으로 비틀고, 군데군데 피부 밑으로 숨게 끊는다
  vec2 p = vRest.xy + 0.0025 * vec2(gh_noise(vRest * 90.0) - 0.5, gh_noise(vRest * 90.0 + 7.3) - 0.5);
  float d = 1.0;
  for (int i = 0; i < ${VEINS.length}; i++) d = min(d, gh_segDist(p, GH_VEINS[i]));
  float w = ${L.veinWidthM.toFixed(4)} * (0.75 + 0.5 * gh_noise(vRest * 150.0));
  float hide = smoothstep(0.25, 0.6, gh_noise(vRest * 55.0 + 3.1));
  return dorsal * hide * (1.0 - smoothstep(0.0, w, d)) * smoothstep(-0.004, 0.008, vRest.y);
}
float gh_palmMask() {
  float palm = smoothstep(0.3, 0.75, vRestN.z);
  float d = 1.0;
  for (int i = 0; i < ${PALM_LINES.length}; i++) d = min(d, gh_segDist(vRest.xy, GH_PALM[i]));
  d += 0.0005 * gh_noise(vRest * 300.0);
  return palm * (1.0 - smoothstep(0.0, 0.0016, d)) * (0.5 + 0.5 * gh_noise(vRest * 120.0));
}
// 마디 주름: 손등 쪽은 가는 여러 줄, 손바닥 쪽은 굵은 한 줄
float gh_knuckle() {
  float h = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec3 r = vRest - ghKnPos[i];
    float a = dot(r, ghKnDir[i]);
    float lat = length(r - a * ghKnDir[i]);
    float near = exp(-pow(a / 0.0075, 2.0)) * (1.0 - smoothstep(0.009, 0.013, lat));
    float back = smoothstep(0.1, 0.5, -dot(vRestN, vec3(0.0, 0.0, 1.0)));
    float wob = a + 0.0006 * (gh_noise(r * 900.0) - 0.5);
    h += near * back * 0.5 * sin(wob * 6.2832 / 0.0016);
    h -= exp(-pow(a / 0.0009, 2.0)) * (1.0 - smoothstep(0.008, 0.012, lat)) * (1.0 - back) * 1.4;
  }
  return h;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float ghMot = gh_noise(vRest * 70.0) * 0.6 + gh_noise(vRest * 210.0) * 0.4;
diffuseColor.rgb = mix(diffuseColor.rgb, ghMottle, ${L.mottleAmount.toFixed(3)} * ghMot);
float ghV = gh_veinMask();
diffuseColor.rgb = mix(diffuseColor.rgb, ghVein, ${L.veinAmount.toFixed(3)} * ghV * (1.0 - vNail));
diffuseColor.rgb *= 1.0 - 0.06 * gh_palmMask() * (1.0 - vNail);
diffuseColor.rgb = mix(diffuseColor.rgb, ghNail, vNail);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float ghPore = gh_noise(vRest * ${L.poreFreq.toFixed(1)});
roughnessFactor = mix(roughnessFactor + 0.08 * (ghPore - 0.5), ${L.nailRoughness.toFixed(2)}, vNail);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float skin = 1.0 - vNail;
  float h = (gh_noise(vRest * ${L.poreFreq.toFixed(1)}) - 0.5) * ${L.poreDepth.toFixed(5)} * skin;
  h += (gh_noise(vRest * ${(L.poreFreq * 2.3).toFixed(1)}) - 0.5) * ${L.fineLineDepth.toFixed(5)} * skin;
  h += gh_knuckle() * ${L.wrinkleDepth.toFixed(5)} * skin;
  h += gh_veinMask() * ${L.veinRaise.toFixed(5)} * skin;
  h -= gh_palmMask() * ${L.palmLineDepth.toFixed(5)} * skin;
  normal = gh_perturb(-vViewPosition, normal, h, faceDirection);
}`)
  }
  m.customProgramCacheKey = () => 'ghost_skin_look'
  return m
}

/** 손목 절단면: 피 없이 매끈하고 창백한 단면. 가장자리만 피부 한 겹이 얇게 드러난다 */
export function makeCutMaterial(center: THREE.Vector3, radius: number): THREE.MeshPhysicalMaterial {
  const L = GHOST_LOOK
  const m = new THREE.MeshPhysicalMaterial({
    name: 'ghost_cut_look', color: L.cut, roughness: L.cutRoughness, specularIntensity: 0.6, side: THREE.DoubleSide,
  })
  m.onBeforeCompile = (s) => {
    s.uniforms.ghC = { value: center }
    s.uniforms.ghR = { value: radius }
    s.uniforms.ghRim = { value: new THREE.Color(L.cutRim) }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest; uniform vec3 ghC; uniform float ghR; uniform vec3 ghRim;
${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float ghr = length(vRest - ghC) / ghR;
diffuseColor.rgb *= 0.94 + 0.06 * (1.0 - ghr) + 0.03 * (gh_noise(vRest * 300.0) - 0.5);
diffuseColor.rgb = mix(diffuseColor.rgb, ghRim, smoothstep(0.80, 0.93, ghr));`)
  }
  m.customProgramCacheKey = () => 'ghost_cut_look'
  return m
}
