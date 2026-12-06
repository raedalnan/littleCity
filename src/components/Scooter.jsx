import { useEffect, useMemo, useRef, useState } from "react";
import { CylinderCollider, RigidBody, RoundCuboidCollider, useBeforePhysicsStep, useRapier } from "@react-three/rapier";
import { Html, useAnimations, useGLTF, useKeyboardControls } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { MathUtils, Quaternion, Vector3 } from "three";
import { useGameStore } from "../store.js";
import { useTouchInput } from "../store/touchInput.js";
import { PHYSICS_STEP, readMoveInput } from "../motion.js";
import { findDismountPosition, PLAYER_HALF_HEIGHT, PLAYER_RADIUS, SCOOTER_HULL, SCOOTER_HULL_HEIGHT, scooterCurbLift } from "../collisions.js";

const MAX_SPEED = 12;
const REVERSE_SPEED = 3.4;
const UP = new Vector3(0, 1, 0);

export default function Scooter() {
  const scooter = useGLTF("./scooter.glb");
  const rider = useGLTF("./rider.glb");
  const isMounted = useGameStore((state) => state.isMounted);
  const [isPlayerNear, setIsPlayerNear] = useState(false);
  const [blockedExit, setBlockedExit] = useState(false);
  const modelRef = useRef();
  const rigidBodyRef = useRef();
  const hullRef = useRef();
  const heading = useRef(0);
  const steering = useRef(0);
  const [subscribeKeys, getKeys] = useKeyboardControls();
  const { actions } = useAnimations(rider.animations, modelRef);
  const { world, rapier } = useRapier();
  const scratch = useMemo(() => ({
    input: new Vector3(), rotation: new Quaternion(), velocity: new Vector3(),
    hull: new rapier.RoundCuboid(...SCOOTER_HULL),
    exitCapsule: new rapier.Capsule(PLAYER_HALF_HEIGHT, PLAYER_RADIUS + 0.015),
    exitRay: new rapier.Ray(new Vector3(), new Vector3(0, -1, 0)),
    curbRay: new rapier.Ray(new Vector3(), new Vector3(0, -1, 0)),
  }), [rapier]);

  useEffect(() => {
    const anchor = modelRef.current?.parent;
    if (!anchor) return;
    useGameStore.setState({ scooterAnchor: anchor });
    return () => {
      if (useGameStore.getState().scooterAnchor === anchor) useGameStore.setState({ scooterAnchor: null });
    };
  }, []);

  useEffect(() => {
    for (const scene of [scooter.scene, rider.scene]) {
      scene.traverse((child) => {
        if (child.isMesh) {
          child.receiveShadow = true;
          child.castShadow = true;
        }
      });
    }
  }, [scooter.scene, rider.scene]);

  useEffect(() => {
    function toggleMount() {
      const game = useGameStore.getState();
      const body = rigidBodyRef.current;
      if (!body || (!game.isMounted && !isPlayerNear)) return;

      if (game.isMounted) {
        const exit = findDismountPosition(world, rapier, body, heading.current, scratch.exitCapsule, scratch.exitRay);
        if (!exit) {
          setBlockedExit(true);
          return;
        }
        game.setLastLocation(exit);
        body.setLinvel({ x: 0, y: body.linvel().y, z: 0 }, true);
        steering.current = 0;
      }
      setBlockedExit(false);
      useTouchInput.getState().consumeJump();
      game.setIsMounted(!game.isMounted);
    }
    const unsubscribeKeys = subscribeKeys((keys) => keys.mount, (pressed) => {
      if (pressed) toggleMount();
    });
    const unsubscribeTouch = useTouchInput.subscribe((state, previous) => {
      if (state.RideRequested && !previous.RideRequested) {
        state.consumeRide();
        toggleMount();
      }
    });
    return () => {
      unsubscribeKeys();
      unsubscribeTouch();
    };
  }, [isPlayerNear, rapier, scratch, subscribeKeys, world]);

  useEffect(() => {
    if (!isMounted) return;
    const action = actions.Action;
    action?.reset().play();
    return () => action?.stop();
  }, [actions, isMounted]);

  useEffect(() => {
    if (!blockedExit) return;
    const timeout = window.setTimeout(() => setBlockedExit(false), 2200);
    return () => window.clearTimeout(timeout);
  }, [blockedExit]);

  useBeforePhysicsStep(() => {
    const body = rigidBodyRef.current;
    const hull = hullRef.current;
    if (!body || !hull || !isMounted) return;

    const input = readMoveInput(getKeys(), useTouchInput.getState().move, scratch.input);
    const velocity = body.linvel();
    const sin = Math.sin(heading.current);
    const cos = Math.cos(heading.current);
    const forwardSpeed = velocity.x * sin + velocity.z * cos;
    const lateralSpeed = velocity.x * cos - velocity.z * sin;
    const target = input.z * (input.z < 0 ? REVERSE_SPEED : MAX_SPEED);
    const braking = target * forwardSpeed < 0;
    const acceleration = braking ? 24 : input.z === 0 ? 5 : 12;
    const speed = forwardSpeed + MathUtils.clamp(
      (braking ? 0 : target) - forwardSpeed, -acceleration * PHYSICS_STEP, acceleration * PHYSICS_STEP,
    );

    steering.current = MathUtils.damp(steering.current, -input.x, 13, PHYSICS_STEP);
    const turnRate = MathUtils.lerp(2.5, 1.05, Math.min(1, Math.abs(speed) / MAX_SPEED));
    const rolling = MathUtils.clamp(forwardSpeed / 2.5, -1, 1);
    const turn = steering.current * rolling * turnRate * PHYSICS_STEP;
    if (Math.abs(turn) > 0.0001) {
      const nextHeading = heading.current + turn;
      const position = body.translation();
      position.y += SCOOTER_HULL_HEIGHT + 0.035;
      scratch.rotation.setFromAxisAngle(UP, nextHeading);
      // Rapier rotations set directly by the controller are outside the linear CCD sweep.
      const blocked = world.intersectionWithShape(
        position, scratch.rotation, scratch.hull,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, body,
      );
      if (!blocked) {
        heading.current = nextHeading;
        body.setRotation(scratch.rotation, true);
      }
    }

    const grip = MathUtils.damp(lateralSpeed, 0, 16, PHYSICS_STEP);
    const nextSin = Math.sin(heading.current);
    const nextCos = Math.cos(heading.current);
    const desired = scratch.velocity.set(
      speed * nextSin + grip * nextCos, velocity.y, speed * nextCos - grip * nextSin,
    );
    const { x: driveX, z: driveZ } = desired;
    let blocked = false;
    // Remove throttle into walls while keeping motion along them and away from them.
    world.contactPairsWith(hull, (other) => {
      world.contactPair(hull, other, (contact, flipped) => {
        if (contact.numSolverContacts() === 0 || contact.solverContactDist(0) > 0.035) return;
        const normal = contact.normal();
        if (Math.abs(normal.y) > 0.45) return;
        const x = flipped ? -normal.x : normal.x;
        const z = flipped ? -normal.z : normal.z;
        const intoWall = (desired.x * x + desired.z * z) / (x * x + z * z);
        if (intoWall > 0) {
          blocked = true;
          desired.x -= intoWall * x;
          desired.z -= intoWall * z;
        }
      });
    });
    if (blocked && input.z !== 0) {
      const position = body.translation();
      const lift = scooterCurbLift(
        world, rapier, position, body.rotation(), heading.current,
        { x: driveX, y: velocity.y, z: driveZ }, scratch.hull, scratch.curbRay,
      );
      if (lift > 0) {
        body.setTranslation({ ...position, y: position.y + lift }, true);
        desired.set(driveX, 0, driveZ);
      }
    }
    body.setLinvel(desired, true);
  });

  useFrame((_, delta) => {
    const body = rigidBodyRef.current;
    const actor = modelRef.current;
    if (!body || !actor) return;
    if (!isMounted) {
      actor.rotation.z = 0;
      return;
    }
    const { x, z } = body.linvel();
    const speed = Math.hypot(x, z);
    const lean = -steering.current * 0.3 * Math.min(1, speed / MAX_SPEED);
    actor.rotation.z = MathUtils.damp(actor.rotation.z, lean, 8, delta);
    useGameStore.getState().setPlayerPose(body.translation(), heading.current, speed * 3.6, actor.parent);
  }, -1.5);

  return (
    <RigidBody
      position={[0, 2, 0]}
      type="dynamic"
      colliders={false}
      enabledRotations={[false, false, false]}
      ref={rigidBodyRef}
      linearDamping={isMounted ? 0 : 4}
      ccd
    >
      <CylinderCollider
        args={[1, 2]}
        sensor={true}
        onIntersectionEnter={(enter) => {
          if (enter.other.rigidBodyObject?.name === "player")
            setIsPlayerNear(true);
        }}
        onIntersectionExit={(exit) => {
          if (exit.other.rigidBodyObject?.name === "player")
            setIsPlayerNear(false);
        }}
      />
      <RoundCuboidCollider
        ref={hullRef}
        args={SCOOTER_HULL}
        position={[0, SCOOTER_HULL_HEIGHT, 0]}
        contactSkin={0.018}
        friction={0}
        frictionCombineRule={rapier.CoefficientCombineRule.Min}
      />

      {isMounted && blockedExit && (
        <Html position={[0, 2, 0]} center wrapperClass="scooter-prompt-anchor">
          <div className="scooter-prompt" role="status">No room to dismount</div>
        </Html>
      )}

      {isPlayerNear && !isMounted && (
        <Html position={[0, 1.5, 0]} center wrapperClass="scooter-prompt-anchor">
          <div className="scooter-prompt">Press F or tap Ride</div>
        </Html>
      )}

      <group ref={modelRef}>
        {isMounted ? <primitive object={rider.scene} /> : <primitive object={scooter.scene} />}
      </group>
    </RigidBody>
  );
}
