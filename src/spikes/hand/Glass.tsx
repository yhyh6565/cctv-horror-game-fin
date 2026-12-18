// 거울 유리 (YEO-2701) — 귀신 손이 '유리 너머'에 있다고 읽히게 하는 한 겹.
// 유리 너머는 살짝 흐리고 푸르스름하게 어둡다(PR #7 거울 스파이크의 유리 색조와 같은 방향),
// 앞면에는 천장 형광등이 옅게 비치고 손자국·먼지가 빛을 받아 옅게 뿌옇다.
// 투과·비침은 drei MeshTransmissionMaterial·Environment·Lightformer로 한다(새 자산 없음).
// 흐림: MeshTransmissionMaterial의 표본 흐림(samples)은 4K 화면 전체에서 비싸다(3표본 평균 80 fps, 1표본 102 fps).
// 대신 유리 너머를 낮은 해상도(GLASS.bufferScale)로 그려 넣어 늘어날 때 생기는 부드러움을 흐림으로 쓴다.
import { Environment, Lightformer, MeshTransmissionMaterial, useFBO } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { GLASS, GLASS_Z } from './config'

/** 손자국·먼지 지도(밝을수록 진함): 고정 씨앗 난수로 매번 같은 얼룩을 그린다 */
function smudgeTexture(): THREE.CanvasTexture {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = 'rgb(0,0,0)'
  g.fillRect(0, 0, size, size)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < GLASS.smudges; i++) {
    const x = rnd() * size, y = rnd() * size, r = 4 + rnd() * 12
    const v = Math.round(GLASS.smudgeStrength * (0.4 + 0.6 * rnd()) * 255)
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, `rgba(${v},${v},${v},0.55)`)
    grad.addColorStop(1, `rgba(${v},${v},${v},0)`)
    g.fillStyle = grad
    g.beginPath()
    g.ellipse(x, y, r * (1.5 + rnd() * 2), r * (0.4 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2) // 문지른 자국처럼 길게
    g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.NoColorSpace
  return t
}

export function Glass() {
  const smudge = useMemo(() => smudgeTexture(), [])
  const { size, viewport } = useThree()
  const k = GLASS.bufferScale * viewport.dpr
  // MSAA로 가장자리 계단을 없앤 뒤 늘린다 — 안 그러면 흐림이 아니라 모자이크로 보인다
  const behind = useFBO(Math.round(size.width * k), Math.round(size.height * k), { samples: 4 })
  const glass = useRef<THREE.Group>(null)
  // 유리 너머 그리기: 유리만 숨기고 장면을 낮은 해상도 버퍼에 그린다(톤 매핑은 최종 화면에서 한 번만)
  useFrame(({ gl, scene, camera }) => {
    const g = glass.current
    if (!g) return
    g.visible = false
    const tone = gl.toneMapping
    gl.toneMapping = THREE.NoToneMapping
    gl.setRenderTarget(behind)
    gl.render(scene, camera)
    gl.setRenderTarget(null)
    gl.toneMapping = tone
    g.visible = true
  })
  return (
    <>
      {/* 비칠 것: 천장 형광등 줄과 반대편 벽의 희미한 빛. 장면 조명에도 아주 약하게 쓰인다 */}
      <Environment resolution={128} environmentIntensity={GLASS.envIntensity}>
        <Lightformer form="rect" intensity={1.2} color="#d8ecef" position={[0, 1.2, 1.2]} scale={[2.4, 0.08, 1]} rotation-x={Math.PI / 2.6} />
        <Lightformer form="rect" intensity={0.5} color="#8fa7a3" position={[-1.5, 0.2, 1]} scale={[0.6, 2, 1]} rotation-y={Math.PI / 3} />
      </Environment>
      <group ref={glass}>
        <mesh position={[0, 0, GLASS_Z]}>
          <planeGeometry args={[1.4, 0.9]} />
          <MeshTransmissionMaterial
            buffer={behind.texture}
            transmission={1}
            thickness={0.006}
            roughness={0}
            ior={1.5}
            chromaticAberration={0}
            distortion={0}
            color={GLASS.tint}
            envMapIntensity={GLASS.reflect}
            samples={1}
            backside={false}
          />
        </mesh>
        {/* 유리 겉면 손자국·먼지: 빛을 받아 아주 옅게 뿌옇다. 유리가 '거기 있다'는 단서 */}
        <mesh position={[0, 0, GLASS_Z + 0.001]}>
          <planeGeometry args={[1.4, 0.9]} />
          <meshBasicMaterial
            color={GLASS.haze}
            alphaMap={smudge}
            opacity={GLASS.hazeOpacity}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>
    </>
  )
}
