export const PLAYER_HALF_HEIGHT = 0.5;
export const PLAYER_RADIUS = 0.3;
export const PLAYER_FOOT_OFFSET = PLAYER_HALF_HEIGHT + PLAYER_RADIUS;
export const PLAYER_CONTACT_SKIN = 0.02;

// Half extents of the core, followed by the rounded border.
export const SCOOTER_HULL = [0.1, 0.62, 0.45, 0.2];
export const SCOOTER_HULL_HEIGHT = 0.75;

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
const UP = { x: 0, y: 1, z: 0 };
const MAX_CURB_HEIGHT = 0.27;

export function scooterCurbLift(world, rapier, position, rotation, heading, velocity, hull, ray) {
  const speed = Math.hypot(velocity.x, velocity.z);
  if (speed < 0.1 || Math.abs(velocity.y) > 0.65) return 0;

  const [halfWidth, halfHeight, halfLength, radius] = SCOOTER_HULL;
  const environment = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const center = { x: position.x, y: position.y + SCOOTER_HULL_HEIGHT, z: position.z };
  ray.origin = center;
  const ground = world.castRayAndGetNormal(ray, halfHeight + radius + 0.09, true, environment);
  if (!ground || ground.normal.y < 0.65) return 0;

  const x = velocity.x / speed;
  const z = velocity.z / speed;
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const reach = halfWidth * Math.abs(x * cos - z * sin)
    + halfLength * Math.abs(x * sin + z * cos) + radius + 0.12;
  ray.origin = { x: center.x + x * reach, y: center.y, z: center.z + z * reach };
  const curb = world.castRayAndGetNormal(ray, ground.timeOfImpact, true, environment);
  if (!curb || curb.normal.y < 0.65) return 0;

  const rise = ground.timeOfImpact - curb.timeOfImpact;
  if (rise < 0.04 || rise > MAX_CURB_HEIGHT) return 0;

  // Check headroom and forward clearance for the whole hull before raising it.
  const lift = rise + 0.022;
  if (world.castShape(center, rotation, UP, hull, 0, lift, false, environment)) return 0;
  center.y += lift;
  if (world.castShape(center, rotation, { x, y: 0, z }, hull, 0.01, 0.16, true, environment)) return 0;
  return lift;
}

export function findDismountPosition(world, rapier, scooter, heading, capsule, ray) {
  const origin = scooter.translation();
  const rightX = Math.cos(heading);
  const rightZ = -Math.sin(heading);
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);
  const environment = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
  const solids = rapier.QueryFilterFlags.EXCLUDE_SENSORS;

  for (const [side, forward] of [[1, 0], [-1, 0], [1, -0.65], [-1, -0.65], [0, -1.25], [0, 1.25]]) {
    const x = origin.x + rightX * side + forwardX * forward;
    const z = origin.z + rightZ * side + forwardZ * forward;
    ray.origin = { x, y: origin.y + 1.15, z };
    ray.dir = { x: 0, y: -1, z: 0 };
    const floor = world.castRayAndGetNormal(ray, 2, true, environment);
    if (!floor || floor.normal.y < 0.65) continue;

    const y = ray.origin.y - floor.timeOfImpact + PLAYER_FOOT_OFFSET + 0.05;
    const position = { x, y, z };
    if (world.intersectionWithShape(position, IDENTITY, capsule, solids)) continue;

    // Sweep the walking capsule out of the seat so an exit cannot cross a wall.
    const start = { x: origin.x, y, z: origin.z };
    const distance = Math.hypot(x - start.x, z - start.z);
    const direction = { x: (x - start.x) / distance, y: 0, z: (z - start.z) / distance };
    if (world.castShape(start, IDENTITY, direction, capsule, 0, distance, false, environment)) continue;
    return position;
  }
  return null;
}
