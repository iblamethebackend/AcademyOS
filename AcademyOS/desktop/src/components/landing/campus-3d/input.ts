export interface WalkInput {
  keys: Set<string>;
  yaw: number;
  pitch: number;
  distance: number;
  reset: number;
}
export function initialInput(): WalkInput {
  return { keys: new Set(), yaw: 0, pitch: 0.45, distance: 6.2, reset: 0 };
}
export const movementKeys = [
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
];
