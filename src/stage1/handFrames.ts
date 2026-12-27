import * as THREE from 'three'
import type { RefObject } from 'react'

export interface HandFrames {
  mine: RefObject<HTMLDivElement | null>
  ghost: RefObject<HTMLDivElement | null>
}

export function setOutline(node: HTMLElement | null, points: THREE.Vector3[] | null, camera: THREE.Camera, world?: THREE.Object3D) {
  if (!node) return
  if (!points) {
    node.style.visibility = 'hidden'
    return
  }
  const bounds = new THREE.Box2()
  const p = new THREE.Vector3()
  for (const point of points) {
    p.copy(point)
    world?.localToWorld(p)
    p.project(camera)
    bounds.expandByPoint(new THREE.Vector2((p.x + 1) * 50, (1 - p.y) * 50))
  }
  const { min, max } = bounds
  if (max.x < 0 || max.y < 0 || min.x > 100 || min.y > 100 || max.x - min.x > 55 || max.y - min.y > 70) {
    node.style.visibility = 'hidden'
    return
  }
  node.style.left = `calc(${min.x}% - var(--hand-pad))`
  node.style.top = `calc(${min.y}% - var(--hand-pad))`
  node.style.width = `calc(${max.x - min.x}% + 2 * var(--hand-pad))`
  node.style.height = `calc(${max.y - min.y}% + 2 * var(--hand-pad))`
  node.style.visibility = 'visible'
  node.dataset.below = String(min.y < 9)
  node.dataset.edge = max.x > 90 ? 'left' : min.x < 10 ? 'right' : ''
}

export function arrangeDuelLabels(frames: HandFrames) {
  const mine = frames.mine.current
  const ghost = frames.ghost.current
  const activeHands = [mine, ghost].filter(hand => hand?.style.visibility === 'visible')
  const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  const mineTag = mine?.firstElementChild
  const ghostTag = ghost?.firstElementChild
  if (ghost && mineTag && ghostTag && activeHands.length === 2) {
    ghost.removeAttribute('data-raised')
    if (overlaps(mineTag.getBoundingClientRect(), ghostTag.getBoundingClientRect()))
      ghost.dataset.raised = 'true'
  }
}
