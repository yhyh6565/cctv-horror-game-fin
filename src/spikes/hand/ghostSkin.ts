// 귀신 손 재질 (YEO-2711 본 제작) — 기준 그림 docs/research/hand-spike-2026-12-18/reference/hand-ref-paper-openart.jpg.
// 핏기 없는 상아빛 피부 + CC0 피부 결 텍스처(높이·거칠기·AO, LICENSES.md) + 손등 핏줄·손목 대리석 핏줄
// + 마디 주름·손금 + 다듬은 손톱 + 피 없이 깨끗한 절단면.
// 무늬·텍스처는 모두 쉬는 자세(rest) 좌표로 정하므로(텍스처는 세 방향 투영) 손가락이 굽어도 피부에 붙어 다닌다.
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

// 손목·팔 핏줄(gh_armVein): [중심 각도, 흔들림 폭, 흔들림 빈도(1/m), 위상], [시작 높이, 끝 높이, 굵기 배율]
const ARM_VEINS: [[number, number, number, number], [number, number, number]][] = [
  [[1.75, 0.10, 55, 0.0], [-0.07, 0.012, 1.0]], // 손바닥 쪽 가운데 줄기
  [[1.30, 0.12, 70, 1.3], [-0.07, 0.006, 0.8]],
  [[2.20, 0.09, 48, 2.1], [-0.07, 0.004, 0.75]],
  [[1.55, 0.22, 90, 0.7], [-0.045, -0.012, 0.55]], // 가는 곁가지
  [[2.00, 0.25, 85, 3.0], [-0.03, 0.002, 0.5]],
  [[0.95, 0.15, 60, 4.2], [-0.07, -0.02, 0.6]], // 엄지 쪽 옆
  [[-1.45, 0.12, 50, 1.0], [-0.07, -0.006, 0.7]], // 손등 쪽
  [[1.05, 0.30, 110, 2.4], [-0.05, -0.025, 0.45]], // 잔가지
  [[2.45, 0.28, 120, 5.1], [-0.06, -0.03, 0.45]],
  [[1.70, 0.35, 140, 0.3], [-0.02, 0.010, 0.4]],
]

// 옅은 잔금(모델 XY): 운명선·엄지 두덩·새끼 두덩의 잔주름. 큰 손금의 절반 세기
// (손목 팔찌 주름은 이음매 띠처럼 보여 뺐다, 연희 2026-12-18)
const PALM_FAINT: [number, number, number, number][] = [
  [-0.004, 0.014, -0.006, 0.034], [-0.006, 0.034, -0.009, 0.056],
  [0.024, 0.041, 0.034, 0.033], [0.021, 0.031, 0.032, 0.024], [0.019, 0.022, 0.030, 0.017],
  [-0.041, 0.036, -0.029, 0.032], [-0.042, 0.027, -0.031, 0.022],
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

// 음수 색을 0 이상으로(3d-scene 규칙 13: 작은 삼각형의 MSAA 외삽이 음수 → sRGB 변환 NaN → 블룸이 번진다)
const CLAMP_OUT = 'outgoingLight = max(outgoingLight, vec3(0.0));\n#include <opaque_fragment>'

const DETAIL_TEXELS = 1024 // ghost-skin-detail.png 한 변(tools/blender/pack_skin_texture.py SIZE)

// 피부 결 텍스처를 쉬는 자세 좌표에서 세 방향(YZ·ZX·XY)으로 투영해 법선 쪽 가중치로 섞는다. UV 이음매가 없다
const TRIPLANAR = /* glsl */ `
vec3 gh_detail(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
  return texture2D(ghDetail, p.yz * ghTile).rgb * w.x
       + texture2D(ghDetail, p.zx * ghTile).rgb * w.y
       + texture2D(ghDetail, p.xy * ghTile).rgb * w.z;
}
`

/** 피부(+손톱) 재질. detail = 피부 결 텍스처(R 높이 · G 거칠기 · B AO) */
export function makeSkinMaterial(knuckles: Knuckle[], detail: THREE.Texture): THREE.MeshPhysicalMaterial {
  const L = GHOST_LOOK
  const m = new THREE.MeshPhysicalMaterial({
    name: 'ghost_skin_look',
    color: L.skin,
    roughness: L.skinRoughness,
    specularIntensity: L.skinSpecular,
    sheen: L.sheen,
    sheenRoughness: 0.8,
    sheenColor: new THREE.Color(L.skin),
    clearcoat: L.nailClearcoat, // 손톱에만: 셰이더가 손톱 밖에서는 0으로 만든다
    clearcoatRoughness: 0.35,
  })
  const uniforms = {
    ghDetail: { value: detail },
    ghTile: { value: 1 / L.detailTileM },
    ghKnPos: { value: knuckles.map((k) => k.pos) },
    ghKnDir: { value: knuckles.map((k) => k.dir) },
    ghNail: { value: new THREE.Color(L.nail) },
    ghVein: { value: new THREE.Color(L.vein) },
    ghMottle: { value: new THREE.Color(L.mottle) },
    ghTip: { value: new THREE.Color(L.tip) },
    ghCrease: { value: new THREE.Color(L.crease) },
    ghWarm: { value: new THREE.Color(L.mottleWarm) },
    ghSss: { value: new THREE.Color(L.sssColor) },
    ghShadow: { value: new THREE.Color(L.shadowTint) },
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
uniform vec3 ghNail; uniform vec3 ghVein; uniform vec3 ghMottle; uniform vec3 ghTip; uniform vec3 ghCrease;
uniform sampler2D ghDetail; uniform float ghTile;
uniform vec3 ghWarm; uniform vec3 ghSss; uniform vec3 ghShadow;
const vec4 GH_VEINS[${VEINS.length}] = vec4[](${segList(VEINS)});
const vec4 GH_PALM[${PALM_LINES.length}] = vec4[](${segList(PALM_LINES)});
const vec4 GH_FAINT[${PALM_FAINT.length}] = vec4[](${segList(PALM_FAINT)});
const vec4 GH_ARMV_A[${ARM_VEINS.length}] = vec4[](${ARM_VEINS.map(([a]) => `vec4(${a.map((n) => n.toFixed(3)).join(',')})`).join(',')});
const vec3 GH_ARMV_B[${ARM_VEINS.length}] = vec3[](${ARM_VEINS.map(([, b]) => `vec3(${b.map((n) => n.toFixed(3)).join(',')})`).join(',')});
${NOISE}
${TRIPLANAR}
float gh_veinMask() {
  float dorsal = smoothstep(0.25, 0.7, -vRestN.z);
  // 구불구불하게: 좌표를 저주파 잡음으로 비틀고, 군데군데 피부 밑으로 숨게 끊는다
  vec2 p = vRest.xy + 0.0025 * vec2(gh_noise(vRest * 90.0) - 0.5, gh_noise(vRest * 90.0 + 7.3) - 0.5);
  float d = 1.0;
  for (int i = 0; i < ${VEINS.length}; i++) d = min(d, gh_segDist(p, GH_VEINS[i]));
  float w = ${L.veinWidthM.toFixed(4)} * (0.75 + 0.5 * gh_noise(vRest * 150.0));
  float hide = smoothstep(0.25, 0.6, gh_noise(vRest * 55.0 + 3.1));
  // 피부 밑에 비치는 것처럼 심을 흐리게, 둘레로 옅게 번진다
  float v = max(0.6 * (1.0 - smoothstep(0.0, w * 1.6, d)), 0.35 * (1.0 - smoothstep(0.0, w * 4.0, d)));
  return dorsal * hide * v * smoothstep(-0.004, 0.008, vRest.y);
}
// 손목·팔 토막의 핏줄(기준 그림): 팔 둘레 각도·길이 좌표에서 길게 이어지며 가늘게 갈라지는 청보라 선.
// 각 줄 = (시작 각도, 흔들림 폭, 흔들림 빈도, 위상, 시작 높이, 끝 높이, 굵기 배율). 높이는 손목 관절 기준(미터, 아래가 팔)
float gh_armVein() {
  float arm = 1.0 - smoothstep(-0.002, 0.016, vRest.y);
  float th = atan(vRest.z, vRest.x); // 팔 둘레 각도. 손바닥 쪽 = +pi/2
  float y = vRest.y + 0.002 * (gh_noise(vRest * 140.0) - 0.5) * 10.0;
  float r = length(vRest.xz);
  float v = 0.0;
  for (int i = 0; i < ${ARM_VEINS.length}; i++) {
    vec4 a = GH_ARMV_A[i]; vec3 b = GH_ARMV_B[i];
    float c = a.x + a.y * sin(y * a.z + a.w) + 0.06 * (gh_noise(vec3(y * 45.0, float(i) * 3.1, 0.5)) - 0.5);
    float d = abs(atan(sin(th - c), cos(th - c))) * r; // 각도 차 → 피부 위 거리(미터)
    float w = ${L.veinWidthM.toFixed(4)} * 0.5 * b.z * (0.7 + 0.6 * gh_noise(vRest * 200.0));
    float span = smoothstep(b.x - 0.004, b.x + 0.004, y) * (1.0 - smoothstep(b.y - 0.006, b.y + 0.004, y));
    // 흐린 심 + 피부 밑으로 번진 넓고 옅은 테(펜 선처럼 또렷하지 않게)
    v = max(v, max(0.55 * (1.0 - smoothstep(0.0, w * 1.8, d)), 0.4 * (1.0 - smoothstep(0.0, w * 6.0, d))) * span);
  }
  float fade = 0.55 + 0.45 * smoothstep(0.25, 0.6, gh_noise(vRest * 60.0 + 1.7)); // 군데군데 피부 밑으로 옅어진다
  return arm * fade * v;
}
float gh_palmMask() {
  float palm = smoothstep(0.3, 0.75, vRestN.z);
  vec2 p = vRest.xy + 0.0007 * vec2(gh_noise(vRest * 220.0) - 0.5, gh_noise(vRest * 220.0 + 3.0) - 0.5);
  float d = 1.0;
  for (int i = 0; i < ${PALM_LINES.length}; i++) d = min(d, gh_segDist(p, GH_PALM[i]));
  float f = 1.0;
  for (int i = 0; i < ${PALM_FAINT.length}; i++) f = min(f, gh_segDist(p, GH_FAINT[i]));
  float main = (1.0 - smoothstep(0.0, 0.002, d)) * (0.35 + 0.65 * gh_noise(vRest * 120.0));
  float faint = 0.4 * (1.0 - smoothstep(0.0, 0.0012, f)) * smoothstep(0.25, 0.65, gh_noise(vRest * 150.0 + 6.0));
  return palm * max(main, faint);
}
// 손끝·팔 쪽 잿빛(기준 그림): 손바닥 가운데에서 멀수록 어둡고 잿빛이 된다. 손끝이 가장 어둡다
float gh_tipShade() {
  float r = length(vRest.xy - vec2(${L.palmCenter[0].toFixed(3)}, ${L.palmCenter[1].toFixed(3)}));
  float fingers = smoothstep(${L.tipFrom.toFixed(3)}, ${L.tipTo.toFixed(3)}, r) * smoothstep(0.03, 0.06, vRest.y);
  float arm = (1.0 - smoothstep(-0.06, 0.0, vRest.y)) * ${L.armShade.toFixed(3)};
  return max(fingers, arm);
}
// 손바닥 쪽 마디 주름 골(색)
float gh_creaseLine() {
  float c = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec3 r = vRest - ghKnPos[i];
    float a = dot(r, ghKnDir[i]);
    float lat = length(r - a * ghKnDir[i]);
    float front = smoothstep(0.1, 0.5, dot(vRestN, vec3(0.0, 0.0, 1.0)));
    c = max(c, (exp(-pow((a - 0.0012) / 0.0009, 2.0)) + 0.7 * exp(-pow((a + 0.0012) / 0.0009, 2.0))) * (1.0 - smoothstep(0.007, 0.011, lat)) * front);
  }
  return c;
}
// 마디 주름: 손등 쪽은 가는 여러 줄, 손바닥 쪽은 굵은 한 줄
float gh_knuckle() {
  float h = 0.0;
  for (int i = 0; i < ${N}; i++) {
    vec3 r = vRest - ghKnPos[i];
    float a = dot(r, ghKnDir[i]);
    float lat = length(r - a * ghKnDir[i]);
    float near = exp(-pow(a / 0.0045, 2.0)) * (1.0 - smoothstep(0.007, 0.011, lat)) * (0.4 + 0.6 * gh_noise(r * 400.0));
    float back = smoothstep(0.1, 0.5, -dot(vRestN, vec3(0.0, 0.0, 1.0)));
    float wob = a + 0.0006 * (gh_noise(r * 900.0) - 0.5);
    h += near * back * 0.5 * sin(wob * 6.2832 / 0.0016);
    h -= exp(-pow(a / 0.0009, 2.0)) * (1.0 - smoothstep(0.008, 0.012, lat)) * (1.0 - back) * 1.4;
  }
  return h;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 ghDet = gh_detail(vRest, vRestN);
float ghSkin = 1.0 - vNail;
float ghMot = gh_noise(vRest * 30.0) * 0.45 + gh_noise(vRest * 70.0) * 0.35 + gh_noise(vRest * 210.0) * 0.2;
diffuseColor.rgb = mix(diffuseColor.rgb, ghMottle, ${L.mottleAmount.toFixed(3)} * ghMot);
// 큰 얼룩: 피부 밑 색이 몇 cm 단위로 따뜻하게·잿빛으로 고르지 않다(마네킹처럼 한 색이 아니게)
float ghLow = smoothstep(0.3, 0.75, gh_noise(vRest * 14.0 + 2.0) * 0.7 + gh_noise(vRest * 33.0) * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, ghWarm, ${L.mottleWarmAmount.toFixed(3)} * ghLow);
// 손톱 가장자리는 피부로 스며들게(정점 마스크를 한 번 더 부드럽게) — 붙인 원판처럼 보이지 않게.
// 손끝 잿빛보다 먼저 칠해 손톱도 손끝과 함께 어두워진다(나중에 칠하면 밝은 원판이 떠 보였다)
float ghNailSoft = smoothstep(0.15, 1.0, vNail);
diffuseColor.rgb = mix(diffuseColor.rgb, ghNail, ${L.nailAmount.toFixed(3)} * ghNailSoft);
diffuseColor.rgb = mix(diffuseColor.rgb, ghTip, ${L.tipAmount.toFixed(3)} * gh_tipShade());
float ghV = max(gh_veinMask() * ${L.veinAmount.toFixed(3)}, gh_armVein() * ${L.armVeinAmount.toFixed(3)});
diffuseColor.rgb = mix(diffuseColor.rgb, ghVein, ghV * ghSkin);
diffuseColor.rgb = mix(diffuseColor.rgb, ghCrease, ${L.creaseAmount.toFixed(3)} * max(gh_palmMask(), gh_creaseLine()) * ghSkin);
diffuseColor.rgb *= 1.0 - ${L.cavity.toFixed(3)} * (1.0 - ghDet.b) * ghSkin;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor + ${L.detailRoughVar.toFixed(3)} * (ghDet.g - 0.5), ${L.nailRoughness.toFixed(2)}, vNail);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // 결이 화면 한 점보다 잘아지면(텍셀이 여러 개 한 점에 들면) 높이를 줄여 모래알처럼 반짝이지 않게 한다
  float ghFoot = length(fwidth(vRest)) * ghTile * ${DETAIL_TEXELS}.0;
  float h = (ghDet.r - 0.5) * ${L.detailDepth.toFixed(6)} * ghSkin * (1.0 - smoothstep(2.0, 6.0, ghFoot));
  h += gh_knuckle() * ${L.wrinkleDepth.toFixed(6)} * ghSkin;
  h += gh_veinMask() * ${L.veinRaise.toFixed(6)} * ghSkin;
  h -= gh_palmMask() * ${L.palmLineDepth.toFixed(6)} * ghSkin;
  normal = gh_perturb(-vViewPosition, normal, h, faceDirection);
}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
material.clearcoat *= vNail * vNail; // 얇은 광은 손톱에만, 가장자리로 갈수록 옅게`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
// 밀랍 피부의 빛 스밈(가짜 표면 밑 산란): 빛이 그늘 쪽으로 감겨 들고, 감겨 든 빛과 그늘은 따뜻한 빛을 띤다
#if NUM_DIR_LIGHTS > 0
for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
  float ghNl = dot(normal, directionalLights[i].direction);
  float ghWrap = max(0.0, (ghNl + ${L.sssWrap.toFixed(3)}) / ${(1 + L.sssWrap).toFixed(3)}) - max(0.0, ghNl);
  reflectedLight.directDiffuse += ghWrap * directionalLights[i].color * BRDF_Lambert(material.diffuseColor) * ghSss * ${L.sssAmount.toFixed(3)} * (1.0 - vNail);
}
#endif
reflectedLight.indirectDiffuse *= ghShadow;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * ${L.wax.toFixed(3)}; // 밀랍처럼 그늘이 살짝 들뜬다`)
      .replace('#include <opaque_fragment>', CLAMP_OUT)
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
diffuseColor.rgb *= 0.95 + 0.05 * (1.0 - ghr) + 0.04 * (gh_noise(vRest * 300.0) - 0.5) + 0.04 * (gh_noise(vRest * 90.0) - 0.5);

diffuseColor.rgb = mix(diffuseColor.rgb, ghRim, smoothstep(0.80, 0.93, ghr));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * ${L.cutWax.toFixed(3)};`)
      .replace('#include <opaque_fragment>', CLAMP_OUT)
  }
  m.customProgramCacheKey = () => 'ghost_cut_look'
  return m
}
