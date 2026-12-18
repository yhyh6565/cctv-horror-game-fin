/* eslint-disable react-hooks/immutability --
   R3F는 useFrame에서 three 객체를 직접 바꾸는 것이 기본 방식이라 React 컴파일러 규칙과 맞지 않는다. 시험 코드(YEO-2702) */
// 후처리: 블룸(붉은 빛줄기) · 필름 그레인 · 비네트 · ACES 톤 매핑 (postprocessing 직접 사용)
import { useEffect, useMemo } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  BloomEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  BlendFunction,
} from 'postprocessing'
import { POST } from './tuning'

/** on=false면 후처리 없이 그린다(비용 비교용). 어느 쪽이든 priority 1로 직접 그린다 */
export function Post({ on, msaa }: { on: boolean; msaa: number }) {
  const { gl, scene, camera, size } = useThree()
  const composer = useMemo(() => {
    const c = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: msaa })
    c.addPass(new RenderPass(scene, camera))
    const bloom = new BloomEffect({
      luminanceThreshold: POST.bloomThreshold,
      intensity: POST.bloomIntensity,
      mipmapBlur: true,
    })
    const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false })
    noise.blendMode.opacity.value = POST.grain
    const vignette = new VignetteEffect({ darkness: POST.vignetteDarkness, offset: POST.vignetteOffset })
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })
    c.addPass(new EffectPass(camera, bloom, tone, vignette, noise))
    return c
  }, [gl, scene, camera, msaa])

  useEffect(() => {
    composer.setSize(size.width, size.height)
  }, [composer, size])
  useEffect(() => () => composer.dispose(), [composer])

  useEffect(() => {
    // 후처리 켬: 톤 매핑은 ToneMappingEffect가 한다. 끔: 렌더러가 직접 한다
    gl.toneMapping = on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
  }, [gl, on])

  useFrame((_, delta) => {
    if (on) composer.render(delta)
    else gl.render(scene, camera)
  }, 1)
  return null
}
