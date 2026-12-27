// Metres and camera coordinates from docs/space-layout.md.
import { DOOR, ROOM } from '../../../spikes/mirror/dimensions'
export { DOOR, MIRROR, RAIL, ROOM } from '../../../spikes/mirror/dimensions'
export { DOOR_MOVE_S, DOOR_STAGES, type DoorStage } from '../../../spikes/mirror/tuning'

export const NORMAL_DOOR_MOVE_S = 1.15

const CAR_DOOR_SEAM = 0.002
export const CAR_LEAF_WIDTH = (DOOR.width - CAR_DOOR_SEAM) / 2
export const CAR_LEAF_CENTER = (DOOR.width + CAR_DOOR_SEAM) / 4

export const CORRIDOR = {
  width: 1.6,
  height: 2.4,
  startZ: -9.775,
  landingZ: -0.775,
  rail: { minX: 0.68, maxX: 0.8, height: 1.1 },
  unitDoors: { width: 0.9, height: 2, centersZ: [-2.375, -4.975, -7.575] },
  call: { position: [0.62, 1.1, -0.785], size: [0.08, 0.14, 0.02], button: 0.03 },
} as const

export const CAR_PANEL = {
  x: -0.625,
  y: 1.31,
  width: 0.21,
  height: 0.54,
  depth: 0.008,
  led: { y: 1.507, width: 0.172, height: 0.065, depth: 0.009 },
  open: { y: 1.093, depth: 0.018 },
} as const

export const PANEL_BUTTONS = [...Array.from({ length: 12 }, (_, i) => String(12 - i)), 'open'].map((id, i) => ({
  id,
  position: [
    CAR_PANEL.x + (id === 'open' ? 0 : i % 2 === 0 ? -0.043 : 0.043),
    CAR_PANEL.open.y + (6 - Math.floor(i / 2)) * 0.049,
    -ROOM.D / 2 + CAR_PANEL.open.depth,
  ] as const,
  size: [0.045, 0.031] as const,
}))

export const MIRROR_FRAME_WIDTH = 0.02
export const EYE_HEIGHT = 1.6

export const CAMERA_C = {
  eye: [0.36, EYE_HEIGHT, 0.38],
  target: [-0.8, 1.535, 0.21],
  fov: 55,
  aspect: 16 / 9,
} as const

export const CAMERA_OPEN_BUTTON = {
  eye: [-0.42, EYE_HEIGHT, 0.25],
  target: [0.0743, 1.3828, -0.5917],
  fov: 67,
} as const

export const CAMERA_RIGHT_MIRROR = {
  eye: [-0.69, EYE_HEIGHT, 0.21],
  target: [0.0322, 1.3442, -0.4327],
  fov: 67,
} as const
