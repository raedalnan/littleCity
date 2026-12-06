import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { Box3, MathUtils, Object3D, Vector3 } from "three";
import { PLAYER_FOOT_OFFSET } from "../collisions.js";
import { useGameStore } from "../store.js";

const SUN_DIRECTION = new Vector3(20, 30, 20).normalize();
const PLANE_NORMAL = new Vector3(0, 0, 1);
const CONTACT_REACH = 0.65;

function projectedExtent(axis, halfSize) {
  return Math.abs(axis.x) * halfSize.x
    + Math.abs(axis.y) * halfSize.y
    + Math.abs(axis.z) * halfSize.z;
}

export function CitySun({ city }) {
  const lightRef = useRef();
  const { position, target, width, height, far } = useMemo(() => {
    const bounds = new Box3().setFromObject(city);
    const center = bounds.getCenter(new Vector3());
    const halfSize = bounds.getSize(new Vector3()).multiplyScalar(0.5);
    const right = new Vector3(0, 1, 0).cross(SUN_DIRECTION).normalize();
    const up = new Vector3().crossVectors(SUN_DIRECTION, right);
    const depth = projectedExtent(SUN_DIRECTION, halfSize);
    const distance = depth + 12;
    const target = new Object3D();
    target.position.copy(center);
    return {
      position: center.addScaledVector(SUN_DIRECTION, distance),
      target,
      width: projectedExtent(right, halfSize) + 4,
      height: projectedExtent(up, halfSize) + 4,
      far: distance + depth + 8,
    };
  }, [city]);

  useLayoutEffect(() => {
    // The shadow camera is owned by the light, so its projection needs an explicit refresh.
    lightRef.current?.shadow.camera.updateProjectionMatrix();
  }, [width, height, far]);

  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={lightRef}
        position={position}
        target={target}
        intensity={5}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-width}
        shadow-camera-right={width}
        shadow-camera-top={height}
        shadow-camera-bottom={-height}
        shadow-camera-near={1}
        shadow-camera-far={far}
        shadow-bias={-0.00008}
        shadow-normalBias={0.012}
      />
    </>
  );
}

export function FootContactShadow() {
  const meshRef = useRef();
  const { world, rapier } = useRapier();
  const ray = useMemo(() => new rapier.Ray(new Vector3(), new Vector3(0, -1, 0)), [rapier]);
  const normal = useMemo(() => new Vector3(), []);
  const uniforms = useMemo(() => ({ strength: { value: 0 } }), []);

  useFrame(() => {
    const mesh = meshRef.current;
    const { cameraAnchor, isMounted } = useGameStore.getState();
    if (!mesh) return;
    mesh.visible = false;
    if (isMounted || !cameraAnchor?.parent) return;

    cameraAnchor.getWorldPosition(ray.origin);
    const hit = world.castRayAndGetNormal(
      ray, PLAYER_FOOT_OFFSET + CONTACT_REACH, true,
      rapier.QueryFilterFlags.ONLY_FIXED | rapier.QueryFilterFlags.EXCLUDE_SENSORS,
    );
    if (!hit || hit.normal.y < 0.6) return;

    normal.copy(hit.normal);
    mesh.position.copy(ray.origin).addScaledVector(ray.dir, hit.timeOfImpact).addScaledVector(normal, 0.007);
    mesh.quaternion.setFromUnitVectors(PLANE_NORMAL, normal);
    const separation = hit.timeOfImpact - PLAYER_FOOT_OFFSET;
    mesh.material.uniforms.strength.value = 0.32 * (1 - MathUtils.smoothstep(separation, 0.03, CONTACT_REACH));
    mesh.scale.setScalar(1 + Math.max(0, separation) * 0.45);
    mesh.visible = true;
  }, -1);

  return (
    <mesh ref={meshRef} visible={false} renderOrder={1}>
      <planeGeometry args={[0.92, 0.72]} />
      <shaderMaterial
        transparent
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 groundUV;
          void main() {
            groundUV = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 groundUV;
          uniform float strength;
          void main() {
            float fade = 1.0 - smoothstep(0.15, 0.5, length(groundUV - 0.5));
            gl_FragColor = vec4(0.0, 0.0, 0.0, strength * fade);
          }
        `}
      />
    </mesh>
  );
}
