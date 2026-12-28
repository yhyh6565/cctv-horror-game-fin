import { Mesh, MeshStandardMaterial, REVISION, ShaderChunk, type Object3D } from 'three'

const physicalInclude = '#include <lights_physical_pars_fragment>'
const beginInclude = '#include <lights_fragment_begin>'
const beforeLoop = 'RectAreaLight rectAreaLight;'

// The LTC table, Fresnel and view-aligned transforms are common to every
// rectangle at this pixel. The clear coat has its own normal and roughness.
const shape = `
mat3 areaBasis(vec3 N, vec3 V) {
  vec3 T1 = normalize( V - N * dot( V, N ) );
  vec3 T2 = -cross( N, T1 );
  return transpose( mat3( T1, T2, N ) );
}
mat3 areaShape(vec4 t1) {
  return mat3(vec3(t1.x,0,t1.y),vec3(0,1,0),vec3(t1.z,0,t1.w));
}
mat3 areaDiffuseMat, areaSpecularMat;
vec3 areaFresnel;
#ifdef USE_CLEARCOAT
  mat3 coatSpecularMat;
  vec3 coatFresnel;
#endif
`
const prepare = `
  vec2 areaUv = LTC_Uv( geometryNormal, geometryViewDir, material.roughness );
  vec4 areaT2 = texture2D( ltc_2, areaUv );
  areaDiffuseMat = areaBasis( geometryNormal, geometryViewDir );
  areaSpecularMat = areaShape( texture2D( ltc_1, areaUv ) ) * areaDiffuseMat;
  areaFresnel = material.specularColorBlended * areaT2.x + ( material.specularF90 - material.specularColorBlended ) * areaT2.y;
  #ifdef USE_CLEARCOAT
    vec2 coatUv = LTC_Uv( geometryClearcoatNormal, geometryViewDir, material.clearcoatRoughness );
    vec4 coatT2 = texture2D( ltc_2, coatUv );
    coatSpecularMat = areaShape( texture2D( ltc_1, coatUv ) ) * areaBasis( geometryClearcoatNormal, geometryViewDir );
    coatFresnel = material.clearcoatF0 * coatT2.x + ( material.clearcoatF90 - material.clearcoatF0 ) * coatT2.y;
  #endif
`
// Keep the r187 corner positions, edge integrals, horizon clipping and light
// accumulation order. Move its one-sided plane test before the three lobes.
const backFace = `
    vec3 lightNormal = cross( rectCoords[ 1 ] - rectCoords[ 0 ], rectCoords[ 3 ] - rectCoords[ 0 ] );
    if ( dot( lightNormal, position - rectCoords[ 0 ] ) < 0.0 ) return;
    `

function stageLightChunks() {
  if (REVISION !== '187') return null
  const begin = ShaderChunk.lights_fragment_begin
  let physical = ShaderChunk.lights_physical_pars_fragment
  if (!begin.includes(beforeLoop) || !physical.includes('if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );')) return null

  const edits: [RegExp | string, string][] = [
    [/vec3 LTC_Evaluate\([\s\S]*?vec3 coords\[ 4 \];/,
      shape + 'vec3 areaPolygon( vec3 P, mat3 mat, const in vec3 rectCoords[ 4 ] ) {\nvec3 coords[ 4 ];'],
    [/vec2 uv = LTC_Uv\( normal, viewDir, roughness \);[\s\S]*?reflectedLight.directSpecular/,
      backFace + 'reflectedLight.directSpecular'],
    [/vec3 Ncc = geometryClearcoatNormal;[\s\S]*?clearcoatSpecularDirect \+=/, 'clearcoatSpecularDirect +='],
    ['fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords )',
      'areaFresnel * areaPolygon( position, areaSpecularMat, rectCoords )'],
    ['LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords )',
      'areaPolygon( position, areaDiffuseMat, rectCoords )'],
    ['fresnelClearcoat * LTC_Evaluate( Ncc, viewDir, position, mInvClearcoat, rectCoords )',
      'coatFresnel * areaPolygon( position, coatSpecularMat, rectCoords )'],
  ]
  for (const [marker, replacement] of edits) {
    const next = physical.replace(marker, () => replacement)
    if (next === physical) return null
    physical = next
  }
  if (physical.includes('LTC_Evaluate(')) return null
  return { physical, begin: begin.replace(beforeLoop, prepare + beforeLoop) }
}

const chunks = stageLightChunks()
const installed = new WeakSet<MeshStandardMaterial>()

export function optimizeAreaLightMaterials(root: Object3D) {
  if (!chunks) return
  root.traverse(object => {
    if (!(object instanceof Mesh)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    for (const material of materials) {
      if (!(material instanceof MeshStandardMaterial) || installed.has(material)) continue
      installed.add(material)
      const compile = material.onBeforeCompile
      const key = material.customProgramCacheKey()
      material.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer)
        const source = shader.fragmentShader
        if (!source.includes(physicalInclude) || !source.includes(beginInclude)) return
        shader.fragmentShader = source.replace(physicalInclude, () => chunks.physical)
          .replace(beginInclude, () => chunks.begin)
      }
      material.customProgramCacheKey = () => 'mirror/stage-area-lights/' + key
      material.needsUpdate = true
    }
  })
}
