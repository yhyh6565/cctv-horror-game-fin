// Physical front surface is x = -ROOM.W / 2. Offsets below are local to it (+z toward the player).
export const DUEL_GLASS = {
  ior: 1.52,
  thickness: .004,
  pigmentLift: .00015,
  layers: { glass: 1, oil: 2, pigment: 3, hand: 4 },
} as const
