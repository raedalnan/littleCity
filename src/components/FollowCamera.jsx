import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { MathUtils, Quaternion, Vector3 } from "three";
import { dampAngle } from "../motion.js";
import { useGameStore } from "../store.js";

const WALK_DISTANCE = 4.2;
const RIDE_DISTANCE = 5.6;
const DEFAULT_PITCH = 0.32;
const ORBIT_SENSITIVITY = 0.005;
const TOUCH_ORBIT_SENSITIVITY = 0.0065;
const CAMERA_RADIUS = 0.27;
const WALK_CLEARANCE = 1.2;
const WALK_RECOVERY_CLEARANCE = 1.55;
const WALK_ALTERNATIVES = [0, -0.75, 0.75, -1.5, 1.5, Math.PI];

function setOrbitDirection(target, yaw, pitch) {
  const horizontal = Math.cos(pitch);
  target.set(-Math.sin(yaw) * horizontal, Math.sin(pitch), -Math.cos(yaw) * horizontal);
}

function restoreMaterials(materials) {
  for (const [material, [colorWrite, depthWrite]] of materials) {
    material.colorWrite = colorWrite;
    material.depthWrite = depthWrite;
  }
  materials.clear();
}

export default function FollowCamera() {
  const { camera, gl } = useThree();
  const { world, rapier } = useRapier();
  const shape = useMemo(() => new rapier.Ball(CAMERA_RADIUS), [rapier]);
  const orbit = useRef({
    yaw: 0, yawTarget: 0, pitch: DEFAULT_PITCH, pitchTarget: DEFAULT_PITCH,
    zoom: 0, pointers: new Map(), lastDrag: -Infinity, distance: WALK_DISTANCE,
    unobstructedDistance: WALK_DISTANCE, height: 0.75, initialized: false,
    walkAlternative: null, hiddenAnchor: null,
  });
  const scratch = useMemo(() => ({
    pivot: new Vector3(), focus: new Vector3(), direction: new Vector3(), preferred: new Vector3(),
    rotation: new Quaternion(), hiddenMaterials: new Map(),
  }), []);

  useEffect(() => {
    const canvas = gl.domElement;
    const view = canvas.ownerDocument.defaultView;
    const state = orbit.current;
    const oldTouchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none";

    function changeZoom(amount) {
      state.zoom = MathUtils.clamp(state.zoom + amount, -1.8, 2.4);
    }

    function orbitBy(dx, dy, sensitivity) {
      state.yawTarget -= dx * sensitivity;
      state.pitchTarget = MathUtils.clamp(
        state.pitchTarget + dy * sensitivity, 0.07, 1.12,
      );
      state.lastDrag = performance.now();
    }

    function startDrag(event) {
      const mouse = event.pointerType === "mouse";
      if (event.button !== 0 || state.pointers.size >= 2) return;
      const firstPointer = state.pointers.values().next().value;
      if (firstPointer && (mouse || firstPointer.mouse)) return;
      state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, mouse });
      canvas.setPointerCapture(event.pointerId);
    }

    function drag(event) {
      const pointer = state.pointers.get(event.pointerId);
      if (!pointer) return;
      if (pointer.mouse && !(event.buttons & 1)) {
        endDrag(event);
        return;
      }
      if (state.pointers.size === 2) {
        const [first, second] = state.pointers.values();
        const other = pointer === first ? second : first;
        const before = Math.hypot(pointer.x - other.x, pointer.y - other.y);
        const after = Math.hypot(event.clientX - other.x, event.clientY - other.y);
        changeZoom((before - after) * 0.015);
      } else {
        orbitBy(
          event.clientX - pointer.x, event.clientY - pointer.y,
          pointer.mouse ? ORBIT_SENSITIVITY : TOUCH_ORBIT_SENSITIVITY,
        );
      }
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      state.lastDrag = performance.now();
    }

    function endDrag(event) {
      if (!state.pointers.delete(event.pointerId)) return;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    }

    function resetDrag() {
      const ids = [...state.pointers.keys()];
      state.pointers.clear();
      for (const id of ids) {
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      }
    }

    function zoom(event) {
      event.preventDefault();
      changeZoom(Math.sign(event.deltaY) * 0.35);
    }

    canvas.addEventListener("pointerdown", startDrag);
    view.addEventListener("pointermove", drag, true);
    view.addEventListener("pointerup", endDrag, true);
    view.addEventListener("pointercancel", endDrag, true);
    canvas.addEventListener("lostpointercapture", endDrag);
    canvas.addEventListener("wheel", zoom, { passive: false });
    view.addEventListener("blur", resetDrag);
    return () => {
      canvas.style.touchAction = oldTouchAction;
      resetDrag();
      view.removeEventListener("blur", resetDrag);
      canvas.removeEventListener("pointerdown", startDrag);
      view.removeEventListener("pointermove", drag, true);
      view.removeEventListener("pointerup", endDrag, true);
      view.removeEventListener("pointercancel", endDrag, true);
      canvas.removeEventListener("lostpointercapture", endDrag);
      canvas.removeEventListener("wheel", zoom);
    };
  }, [gl]);

  useEffect(() => () => {
    restoreMaterials(scratch.hiddenMaterials);
    orbit.current.hiddenAnchor = null;
  }, [scratch]);

  useFrame((_, frameDelta) => {
    const { cameraAnchor, heading, speed, isMounted } = useGameStore.getState();
    if (!cameraAnchor?.parent) return;

    const delta = Math.min(frameDelta, 0.05);
    const state = orbit.current;
    const { pivot, focus, direction, preferred, rotation, hiddenMaterials } = scratch;
    const rideSpeed = isMounted ? MathUtils.clamp(speed / 43.2, 0, 1) : 0;

    if (!state.initialized) {
      state.yaw = state.yawTarget = heading;
      state.initialized = true;
    }
    if (isMounted && speed > 3 && state.pointers.size === 0 && performance.now() - state.lastDrag > 1400) {
      state.yawTarget = dampAngle(state.yawTarget, heading, 3.5, delta);
    }

    state.yaw = dampAngle(state.yaw, state.yawTarget, 21, delta);
    state.pitch = MathUtils.damp(state.pitch, state.pitchTarget, 18, delta);
    state.height = MathUtils.damp(state.height, isMounted ? 1.25 : 0.75, 8, delta);
    state.unobstructedDistance = MathUtils.damp(
      state.unobstructedDistance,
      (isMounted ? RIDE_DISTANCE : WALK_DISTANCE) + state.zoom + rideSpeed * 0.65,
      8,
      delta,
    );

    cameraAnchor.getWorldPosition(pivot);
    pivot.y += state.height;
    setOrbitDirection(preferred, state.yaw, state.pitch);
    direction.copy(preferred);
    const flags = rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS;
    function clearDistance(limit) {
      const hit = world.castShape(pivot, rotation, direction, shape, 0.015, limit, true, flags);
      return hit?.time_of_impact ?? limit;
    }

    const previousAlternative = state.walkAlternative;
    let available = clearDistance(state.unobstructedDistance);
    let alternative = null;
    const minimum = previousAlternative === null ? WALK_CLEARANCE : WALK_RECOVERY_CLEARANCE;
    if (!isMounted && available < minimum) {
      const limit = Math.min(2.35, state.unobstructedDistance);
      const pitch = Math.max(state.pitch, 1.18);
      // Keep the same escape angle until it is blocked or the requested orbit is clear again.
      const angles = previousAlternative === null || previousAlternative === false
        ? WALK_ALTERNATIVES
        : [previousAlternative, ...WALK_ALTERNATIVES.filter((angle) => angle !== previousAlternative)];
      alternative = false;
      for (const angle of angles) {
        setOrbitDirection(direction, state.yaw + angle, pitch);
        available = clearDistance(limit);
        if (available >= WALK_CLEARANCE) {
          alternative = angle;
          break;
        }
      }
    }
    state.walkAlternative = alternative;
    const eyeView = alternative === false;
    const hiddenAnchor = eyeView ? cameraAnchor : null;
    if (state.hiddenAnchor !== hiddenAnchor) {
      restoreMaterials(hiddenMaterials);
      hiddenAnchor?.traverse((object) => {
        if (!object.isMesh) return;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (hiddenMaterials.has(material)) continue;
          // The main color/depth pass hides the model, but it still casts its shadow.
          hiddenMaterials.set(material, [material.colorWrite, material.depthWrite]);
          material.colorWrite = false;
          material.depthWrite = false;
        }
      });
      state.hiddenAnchor = hiddenAnchor;
    }
    available = Math.max(0.04, available);
    const minDistance = isMounted ? 0.04 : WALK_CLEARANCE;
    state.distance = Math.min(
      available,
      previousAlternative !== alternative ? Math.max(minDistance, state.distance)
        : MathUtils.damp(Math.max(minDistance, state.distance), available, 7, delta),
    );
    focus.copy(pivot);
    if (eyeView) {
      camera.position.copy(pivot);
      focus.addScaledVector(preferred, -1);
    } else {
      camera.position.copy(pivot).addScaledVector(direction, state.distance);
    }
    // Keep the rider framed even when the chase camera is squeezed against a wall.
    const lookAhead = rideSpeed * Math.min(0.9, state.distance * 0.2);
    focus.x += Math.sin(heading) * lookAhead;
    focus.z += Math.cos(heading) * lookAhead;
    camera.lookAt(focus);

    const fov = MathUtils.damp(camera.fov, 49 + rideSpeed * 9, 5, delta);
    if (Math.abs(fov - camera.fov) > 0.001) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, -1);

  return null;
}
