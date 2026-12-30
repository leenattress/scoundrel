// ─── Table layout config ────────────────────────────────────────────────────
// Room and table are separate images:
//   /assets/room.webp  - stone floor, fills the screen (decorative, position-free)
//   /assets/table.webp - transparent table top, rendered as its own sized element
//                        (.table-wrap in App.css controls the table size; cards scroll with it via cqw)
//   High-res originals live outside the build in assets/originals/.
// All slot positions below are fractions (0–1) of the TABLE PNG canvas
// (1152×864, including its transparent margins), so cards stay glued to
// the tabletop at any table size. To move things when the table moves,
// measure the new table image (assets/originals/table.png -> public/assets/table.webp) and edit only this file:
//   1. TABLE_RECT  - edges of the wooden tabletop graphic in the table image
//   2. ROOM_SLOTS  - x-centres of the 4 room cards + row y + tilt
//   3. WEAPON_SLOT / DECK_SLOT / DISCARD_SLOT - centre positions (x, y, tilt)
export const TABLE_IMAGE = { width: 1152, height: 864 }

// Measured from assets/originals/table.png (1152×864, transparent margins):
// wooden tabletop graphic spans roughly x 45–1107, y 55–812.
export const TABLE_RECT = { left: 0.039, top: 0.064, right: 0.961, bottom: 0.940 }

// Room cards are spread across the full tabletop width (over the strap
// pairs at x≈0.15–0.23 and x≈0.74–0.83 - cards lie on top of them).
// Cards are laid out in aligned columns across the full tabletop:
// room row (top) over weapon / deck / discard / avoid row (bottom),
// every slot the same card size.
export const ROOM_SLOTS = {
  x: [0.175, 0.39, 0.605, 0.82],
  y: 0.264,
  tilt: [-8, -3, 3, 8],
}

export const WEAPON_SLOT = { x: 0.175, y: 0.665, tilt: -7 }
export const DECK_SLOT = { x: 0.39, y: 0.665, tilt: 5 }
export const DISCARD_SLOT = { x: 0.605, y: 0.665, tilt: 8 }
export const AVOID_SLOT = { x: 0.82, y: 0.665, tilt: -10 }

// Anchor (centre, as fractions of the table image) for an element on the table.
export function slotStyle({ x, y, tilt = 0 }) {
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    transform: `translate(-50%, -50%) rotate(${tilt}deg)`,
  }
}
export function roomSlotStyle(i) {
  return slotStyle({ x: ROOM_SLOTS.x[i], y: ROOM_SLOTS.y, tilt: ROOM_SLOTS.tilt[i] })
}
