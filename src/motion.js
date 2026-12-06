import { MathUtils } from "three";

export const PHYSICS_STEP = 1 / 60;

export function dampAngle(angle, target, response, delta) {
  const difference = MathUtils.euclideanModulo(target - angle + Math.PI, 2 * Math.PI) - Math.PI;
  return angle + MathUtils.damp(0, difference, response, delta);
}

export function readMoveInput(keys, touch, target) {
  const magnitude = Math.min(1, Math.hypot(touch.x, touch.z));
  const strength = Math.max(0, (magnitude - 0.12) / 0.88);
  const scale = magnitude > 0 ? strength / magnitude : 0;
  return target.set(
    MathUtils.clamp(Number(!!keys.right) - Number(!!keys.left) + touch.x * scale, -1, 1),
    0,
    MathUtils.clamp(Number(!!keys.forward) - Number(!!keys.backward) + touch.z * scale, -1, 1),
  );
}
