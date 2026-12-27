import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import type { Vec3 } from './surfaces'
import { dustMap, fingerMarkMap } from './aging'
import { studyGrooveDust } from './surfaceStudy'

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy = 8
  return texture
}

function contactMap(edge: boolean) {
  return canvasTexture(256, 256, (ctx) => {
    const image = ctx.createImageData(256, 256)
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = Math.abs((x + 0.5) / 128 - 1)
        const v = Math.abs((y + 0.5) / 128 - 1)
        const distance = edge
          ? 1 - Math.max(u, v)
          : Math.hypot(Math.max(0, u - 0.78), Math.max(0, v - 0.78))
        const fade = Math.max(0, 1 - distance / (edge ? 0.045 : 0.21)) ** 2
        const index = (y * 256 + x) * 4
        image.data[index + 3] = Math.round(255 * fade)
      }
    }
    ctx.putImageData(image, 0, 0)
  })
}

function wearMap() {
  return canvasTexture(256, 96, (ctx) => {
    // A repeatable spray of short abrasion marks, tapered away from the contact area.
    for (let i = 0; i < 96; i++) {
      const x = 8 + ((i * 67) % 239)
      const y = 13 + ((i * 83) % 70)
      const taper = Math.sin(Math.PI * x / 256) * Math.sin(Math.PI * y / 96) ** 2
      ctx.fillStyle = `rgba(255,255,255,${taper * (0.12 + (i % 7) * 0.067)})`
      ctx.fillRect(x, y, 2 + (i * 17) % 23, i % 5 === 0 ? 2 : 1)
    }
  })
}

function unitNumber(value: string) {
  const texture = canvasTexture(256, 128, (ctx) => {
    ctx.fillStyle = '#252e28'
    ctx.fillRect(0, 0, 256, 128)
    ctx.strokeStyle = '#93978a'
    ctx.lineWidth = 2
    ctx.strokeRect(5, 5, 246, 118)
    ctx.font = '600 78px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#b9b9a7'
    ctx.fillText(value, 128, 69)
  })
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

// eslint-disable-next-line react-refresh/only-export-components -- Materials are shared across the set and mirror copies.
export function useSurfaceDetails() {
  const detail = useMemo(() => {
    const contact = contactMap(false)
    const rim = contactMap(true)
    const scuff = wearMap()
    const unitNumbers = ['1201', '1202', '1203'].map(unitNumber)
    return {
      contact: new THREE.MeshBasicMaterial({ map: contact, transparent: true, depthWrite: false, opacity: 0.54 }),
      rim: new THREE.MeshBasicMaterial({ map: rim, transparent: true, depthWrite: false, opacity: 0.52 }),
      scuff: new THREE.MeshStandardMaterial({
        color: '#b0aa97', map: scuff, transparent: true, depthWrite: false,
        opacity: 0.38, roughness: 0.84, metalness: 0.12,
      }),
      railPolish: new THREE.MeshStandardMaterial({
        color: '#a4a598', map: scuff, transparent: true, depthWrite: false,
        opacity: 0.62, roughness: 0.24, metalness: 0.68,
      }),
      unitNumbers,
    }
  }, [])
  useEffect(() => () => {
    for (const material of [detail.contact, detail.rim, detail.scuff]) {
      material.map?.dispose()
      material.dispose()
    }
    detail.railPolish.dispose()
    detail.unitNumbers.forEach((texture) => texture.dispose())
  }, [detail])
  return detail
}

export type SurfaceDetails = ReturnType<typeof useSurfaceDetails>

function dustRimGeometry(horror: boolean) {
  // Follow the outer 13 or 18 texels and keep the clear center out of the draw.
  const inset = horror ? 0.428 : 0.446
  const positions = [
    [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
    [-inset, -inset], [inset, -inset], [inset, inset], [-inset, inset],
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.flatMap(([x, y]) => [x, y, 0]), 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(positions.flatMap(([x, y]) => [x + 0.5, y + 0.5]), 2))
  geometry.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7])
  geometry.computeVertexNormals()
  return geometry
}

export function DustRim({ at, size, rotation, order, age }: {
  at: Vec3
  size: [number, number]
  rotation?: Vec3
  order?: number
  age: AgeDetails
}) {
  return <mesh name="accumulated-dust" position={at} rotation={rotation} scale={[...size, 1]} renderOrder={order}
    geometry={age.rimGeometry} material={age.dust} />
}

// eslint-disable-next-line react-refresh/only-export-components -- Shared detail maps for the actual car and mirror copies.
export function useAgeDetails(aged: boolean, horror: boolean, study: boolean) {
  const detail = useMemo(() => {
    if (!aged) return null
    const dust = dustMap(horror)
    return {
      rimGeometry: dustRimGeometry(horror),
      dust: new THREE.MeshStandardMaterial({ map: dust, color: horror ? '#a3a194' : '#a99d87',
        roughness: 0.95, transparent: true, opacity: horror ? 0.87 : 0.56, alphaTest: 0.012, depthWrite: false }),
      grooves: new THREE.MeshStandardMaterial({ map: study ? studyGrooveDust() : dust, color: study ? '#d1c8ab' : horror ? '#b1a188' : '#9c8a70',
        roughness: 1, transparent: true, depthWrite: false }),
      fingers: new THREE.MeshStandardMaterial({
        map: fingerMarkMap(), roughness: 0.89, metalness: 0.04, transparent: true,
        side: THREE.DoubleSide, depthWrite: false,
      }),
    }
  }, [aged, horror, study])
  useEffect(() => () => {
    if (!detail) return
    detail.dust.map?.dispose()
    if (detail.grooves.map !== detail.dust.map) detail.grooves.map?.dispose()
    detail.fingers.map?.dispose()
    Object.values(detail).forEach((material) => material.dispose())
  }, [detail])
  return detail
}

export type AgeDetails = NonNullable<ReturnType<typeof useAgeDetails>>

export function SurfaceDetail({ at, size, rotation, material, order = 0 }: {
  at: Vec3
  size: [number, number]
  rotation?: Vec3
  material: THREE.Material
  order?: number
}) {
  return (
    <mesh position={at} rotation={rotation} material={material} renderOrder={order} raycast={() => {}}>
      <planeGeometry args={size} />
    </mesh>
  )
}
