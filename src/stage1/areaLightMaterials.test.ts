import { describe, expect, it } from 'vitest'
import { Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, ShaderChunk, ShaderLib, type WebGLRenderer } from 'three'
import { pressSkinAtGlass } from '../spikes/hand/palmContact'
import { optimizeAreaLightMaterials } from './areaLightMaterials'

function compile(material: MeshStandardMaterial, fragmentShader = ShaderLib.physical.fragmentShader) {
  const program = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0]
  material.onBeforeCompile(program, {} as WebGLRenderer)
  return program
}

describe('stage area lights', () => {
  it('keeps skin pressure and custom uniforms when shared materials are visited again', () => {
    const skin = new MeshPhysicalMaterial()
    skin.onBeforeCompile = shader => { shader.uniforms.skinDetail = { value: 1 } }
    skin.customProgramCacheKey = () => 'skin'
    pressSkinAtGlass(skin, { backX: -0.8, thickness: 0.004, pressure: 1, thumbPeel: 0 })
    const group = new Group().add(new Mesh(undefined, [skin, skin]), new Mesh(undefined, skin))
    optimizeAreaLightMaterials(group)
    const installed = skin.onBeforeCompile
    optimizeAreaLightMaterials(group)
    expect(skin.onBeforeCompile).toBe(installed)
    expect(skin.customProgramCacheKey()).toMatch(/skin-contact$/)
    const program = compile(skin)
    expect(program.uniforms.skinDetail.value).toBe(1)
    expect(program.uniforms.contactBackX.value).toBe(-0.8)
    expect(program.vertexShader).toContain('vContact = vec2(indent')
    expect(program.fragmentShader).toContain('roughnessFactor = mix(roughnessFactor, 0.32, pressure)')
    expect(program.fragmentShader).toContain('dot( lightNormal, position - rectCoords[ 0 ] )')
    expect(program.fragmentShader).toContain('coatSpecularMat = areaShape(')
    expect(program.fragmentShader.indexOf('areaDiffuseMat = areaBasis('))
      .toBeLessThan(program.fragmentShader.indexOf('for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ )'))
  })

  it('preserves custom lighting, unlit materials and stock shaders outside the stage', () => {
    const unlit = new MeshBasicMaterial()
    const standard = new MeshStandardMaterial()
    const outside = new MeshStandardMaterial()
    const basicCompile = unlit.onBeforeCompile
    const stock = ShaderChunk.lights_physical_pars_fragment
    optimizeAreaLightMaterials(new Group().add(new Mesh(undefined, standard), new Mesh(undefined, unlit)))
    const custom = 'void main() { gl_FragColor = vec4(1.0); }'
    expect(compile(standard, custom).fragmentShader).toBe(custom)
    const customLoop = ShaderLib.physical.fragmentShader.replace('#include <lights_fragment_begin>', custom)
    expect(compile(standard, customLoop).fragmentShader).toBe(customLoop)
    expect(unlit.onBeforeCompile).toBe(basicCompile)
    expect(compile(outside).fragmentShader).toBe(ShaderLib.physical.fragmentShader)
    expect(ShaderChunk.lights_physical_pars_fragment).toBe(stock)
  })
})
