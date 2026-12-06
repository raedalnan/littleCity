import { useEffect, useMemo } from "react";
import { Physics, RigidBody, TrimeshCollider, useRapier } from "@react-three/rapier";
import { useGLTF } from "@react-three/drei";
import { Vector3 } from "three";
import Character from "./Character.jsx";
import Scooter from "./Scooter.jsx";
import FollowCamera from "./FollowCamera.jsx";
import { CitySun, FootContactShadow } from "./CityShadows.jsx";
import { MiniMapRenderer } from "./MiniMap.jsx";
import { useGameStore } from "../store.js";
import { PHYSICS_STEP } from "../motion.js";

function buildCityColliders(scene, flags) {
  scene.updateWorldMatrix(true, true);
  const vertex = new Vector3();
  const colliders = [];

  // Each city object keeps one collider, even when glTF splits it by material.
  for (const section of scene.children) {
    const meshes = [];
    let vertexCount = 0;
    let indexCount = 0;
    section.traverseVisible((mesh) => {
      if (!mesh.isMesh) return;
      const position = mesh.geometry.getAttribute("position");
      const index = mesh.geometry.getIndex();
      meshes.push({ mesh, position, index });
      vertexCount += position.count;
      indexCount += index?.count ?? position.count;
    });
    if (indexCount === 0) continue;

    const vertices = new Float32Array(vertexCount * 3);
    const indices = new Uint32Array(indexCount);
    let vertexOffset = 0;
    let indexOffset = 0;
    for (const { mesh, position, index } of meshes) {
      for (let i = 0; i < position.count; i++) {
        vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        vertex.toArray(vertices, (vertexOffset + i) * 3);
      }
      const count = index?.count ?? position.count;
      const mirrored = mesh.matrixWorld.determinant() < 0;
      for (let i = 0; i < count; i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        indices[indexOffset++] = vertexOffset + a;
        indices[indexOffset++] = vertexOffset + (mirrored ? c : b);
        indices[indexOffset++] = vertexOffset + (mirrored ? b : c);
      }
      vertexOffset += position.count;
    }
    colliders.push({ id: section.uuid, args: [vertices, indices, flags] });
  }
  return colliders;
}

function City({ scene }) {
  const { rapier } = useRapier();
  const colliders = useMemo(
    () => buildCityColliders(scene, rapier.TriMeshFlags.FIX_INTERNAL_EDGES),
    [scene, rapier],
  );

  useEffect(() => {
    scene.traverse((child) => {
      if (child.isMesh) {
        child.receiveShadow = true;
        child.castShadow = true;
      }
    });
  }, [scene]);

  return (
    <RigidBody type="fixed" colliders={false}>
      <primitive object={scene} />
      {colliders.map(({ id, args }) => <TrimeshCollider key={id} args={args} />)}
    </RigidBody>
  );
}

export default function Experience({ miniMapCanvas }) {
  const map = useGLTF("./city_physics_safe.glb");
  const isMounted = useGameStore((state) => state.isMounted);

  return (
    <>
      <ambientLight intensity={0.5} />
      <CitySun city={map.scene} />

      <Physics timeStep={PHYSICS_STEP} updatePriority={-2}>
        <FollowCamera />
        <City scene={map.scene} />
        <FootContactShadow />
        {!isMounted && <Character />}
        <Scooter />
        <MiniMapRenderer city={map.scene} canvasRef={miniMapCanvas} />
      </Physics>
    </>
  );
}
