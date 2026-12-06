import { useEffect, useMemo, useRef, useState } from "react";
import { useAnimations, useGLTF, useKeyboardControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { CapsuleCollider, RigidBody, useBeforePhysicsStep, useRapier } from "@react-three/rapier";
import { LoopOnce, MathUtils, Vector3 } from "three";
import { useGameStore } from "../store.js";
import { useTouchInput } from "../store/touchInput.js";
import { PHYSICS_STEP, dampAngle, readMoveInput } from "../motion.js";
import { PLAYER_CONTACT_SKIN, PLAYER_FOOT_OFFSET, PLAYER_HALF_HEIGHT, PLAYER_RADIUS } from "../collisions.js";

const WALK_SPEED = 3;
const RUN_SPEED = 6;
const JUMP_SPEED = 5.3;
const JUMP_BUFFER = 0.14;
const COYOTE_TIME = 0.1;
const ANIMATIONS = ["idle", "walking", "running", "jumping"];

export default function Character() {
  const bodyRef = useRef();
  const modelRef = useRef();
  const motion = useRef({ heading: 0, jumpBuffer: 0, groundGrace: 0, airborne: false });
  const camera = useThree((state) => state.camera);
  const { world, rapier } = useRapier();
  const groundRay = useMemo(() => new rapier.Ray(new Vector3(), new Vector3(0, -1, 0)), [rapier]);
  const scratch = useMemo(() => ({
    input: new Vector3(), forward: new Vector3(), direction: new Vector3(),
  }), []);

  const model = useGLTF("./Character.glb");
  const [subscribeKeys, getKeys] = useKeyboardControls();
  const { actions } = useAnimations(model.animations, modelRef);
  const [spawn] = useState(() => {
    const { x, y, z } = useGameStore.getState().lastLocation;
    return [x, y, z];
  });

  useEffect(() => subscribeKeys((keys) => keys.jump, (pressed) => {
    if (pressed) motion.current.jumpBuffer = JUMP_BUFFER;
  }), [subscribeKeys]);

  useEffect(() => {
    model.scene.traverse((child) => {
      if (child.isMesh) {
        child.receiveShadow = true;
        child.castShadow = true;
      }
    });
    for (const name of ANIMATIONS) {
      actions[name]?.reset().setEffectiveWeight(name === "idle" ? 1 : 0).play();
    }
    actions.jumping?.setLoop(LoopOnce, 1);
    if (actions.jumping) actions.jumping.clampWhenFinished = true;
  }, [actions, model.scene]);

  useBeforePhysicsStep(() => {
    const body = bodyRef.current;
    if (!body) return;

    const state = motion.current;
    const keys = getKeys();
    const touch = useTouchInput.getState();
    const velocity = body.linvel();
    const position = body.translation();
    const input = readMoveInput(keys, touch.move, scratch.input).clampLength(0, 1);
    if (touch.jumpRequested) {
      state.jumpBuffer = JUMP_BUFFER;
      touch.consumeJump();
    }

    // Sample beneath the center and toward travel so pavement edges still support the capsule.
    const probeX = velocity.x * 0.035;
    const probeZ = velocity.z * 0.035;
    let grounded = false;
    if (velocity.y <= 0.5) {
      for (const offset of [0, 1, -1]) {
        groundRay.origin.set(position.x + probeX * offset, position.y, position.z + probeZ * offset);
        const hit = world.castRayAndGetNormal(
          groundRay, PLAYER_FOOT_OFFSET + 0.09, true,
          rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, body,
        );
        if (hit?.normal.y >= 0.65) {
          grounded = true;
          break;
        }
        if (probeX === 0 && probeZ === 0) break;
      }
    }
    state.groundGrace = grounded ? COYOTE_TIME : Math.max(0, state.groundGrace - PHYSICS_STEP);
    state.airborne = !grounded;

    camera.getWorldDirection(scratch.forward);
    scratch.forward.y = 0;
    scratch.forward.normalize();
    const { x, z } = scratch.forward;
    const direction = scratch.direction.set(
      x * input.z - z * input.x, 0, z * input.z + x * input.x,
    );
    if (input.lengthSq() > 0) {
      state.heading = dampAngle(state.heading, Math.atan2(direction.x, direction.z), 18, PHYSICS_STEP);
    }

    const speed = keys.run || touch.running ? RUN_SPEED : WALK_SPEED;
    const response = grounded ? (input.lengthSq() > 0 ? 18 : 24) : 4;
    let verticalSpeed = velocity.y;
    if (state.jumpBuffer > 0 && state.groundGrace > 0) {
      verticalSpeed = JUMP_SPEED;
      state.jumpBuffer = 0;
      state.groundGrace = 0;
      state.airborne = true;
    }
    state.jumpBuffer = Math.max(0, state.jumpBuffer - PHYSICS_STEP);
    body.setLinvel({
      x: MathUtils.damp(velocity.x, direction.x * speed, response, PHYSICS_STEP),
      y: verticalSpeed,
      z: MathUtils.damp(velocity.z, direction.z * speed, response, PHYSICS_STEP),
    }, true);
  });

  const wasAirborne = useRef(false);
  useFrame((_, delta) => {
    const body = bodyRef.current;
    const actor = modelRef.current;
    if (!body || !actor) return;

    const { heading, airborne } = motion.current;
    actor.rotation.y = heading;
    const velocity = body.linvel();
    const speed = Math.hypot(velocity.x, velocity.z);
    const moveWeight = MathUtils.smoothstep(speed, 0.12, 0.8);
    const runWeight = MathUtils.smoothstep(speed, WALK_SPEED, RUN_SPEED);
    if (airborne && !wasAirborne.current) actions.jumping?.reset().play();
    wasAirborne.current = airborne;
    const weights = [
      airborne ? 0 : 1 - moveWeight,
      airborne ? 0 : moveWeight * (1 - runWeight),
      airborne ? 0 : moveWeight * runWeight,
      airborne ? 1 : 0,
    ];
    for (const [index, name] of ANIMATIONS.entries()) {
      const action = actions[name];
      if (!action) continue;
      // A clamped jump action can still fade out while its final pose is held.
      action.setEffectiveWeight(MathUtils.damp(action.weight, weights[index], 16, delta));
    }

    const { x, y, z } = body.translation();
    useGameStore.getState().setPlayerPose({ x, y, z }, heading, speed * 3.6, actor.parent);
  }, -1.5);

  return (
    <RigidBody
      position={spawn}
      colliders={false}
      type="dynamic"
      ref={bodyRef}
      enabledRotations={[false, false, false]}
      ccd
      name="player"
    >
      <CapsuleCollider
        args={[PLAYER_HALF_HEIGHT, PLAYER_RADIUS]}
        friction={0}
        frictionCombineRule={rapier.CoefficientCombineRule.Min}
        contactSkin={PLAYER_CONTACT_SKIN}
      />
      <group ref={modelRef} position={[0, -PLAYER_FOOT_OFFSET - PLAYER_CONTACT_SKIN, 0]}>
        <primitive object={model.scene} />
      </group>
    </RigidBody>
  );
}
