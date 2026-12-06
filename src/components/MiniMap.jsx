import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  Box3, Color, DoubleSide, Mesh, OrthographicCamera, Scene, ShaderMaterial,
  Vector3, WebGLRenderTarget,
} from "three";
import { useGameStore } from "../store.js";

const RASTER_SIZE = 512;
const MAP_SIZE = 200;
const CENTER = MAP_SIZE / 2;
const WORLD_VIEW = 58;
const PIXELS_PER_UNIT = MAP_SIZE / WORLD_VIEW;
const SCOOTER_COLOR = "#6ce6d2";
const MAP_BACKGROUND = "#19252d";

function rasterizeCity(renderer, city) {
  city.updateWorldMatrix(true, true);
  const bounds = new Box3().setFromObject(city);
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const span = Math.max(size.x, size.z) + 4;
  const half = span / 2;
  const camera = new OrthographicCamera(-half, half, half, -half, 0.1, size.y + 10);
  camera.position.set(center.x, bounds.max.y + 5, center.z);
  camera.up.set(0, 0, -1);
  camera.lookAt(center);

  // Use the real silhouettes and ground levels, without loading another level or its textures.
  const scene = new Scene();
  scene.background = new Color(25 / 255, 37 / 255, 45 / 255);
  const material = new ShaderMaterial({
    side: DoubleSide,
    vertexShader: `
      varying float elevation;
      void main() {
        elevation = (modelMatrix * vec4(position, 1.0)).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying float elevation;
      void main() {
        vec3 road = vec3(0.22, 0.28, 0.32);
        vec3 pavement = vec3(0.39, 0.45, 0.46);
        vec3 roof = mix(vec3(0.25, 0.32, 0.36), vec3(0.35, 0.42, 0.46),
          smoothstep(1.0, 16.0, elevation));
        vec3 land = mix(road, pavement, smoothstep(0.04, 0.12, elevation));
        gl_FragColor = vec4(mix(land, roof, smoothstep(0.35, 0.8, elevation)), 1.0);
      }
    `,
  });
  city.traverseVisible((object) => {
    if (!object.isMesh) return;
    const shape = new Mesh(object.geometry, material);
    shape.matrixAutoUpdate = false;
    shape.matrix.copy(object.matrixWorld);
    scene.add(shape);
  });

  const target = new WebGLRenderTarget(RASTER_SIZE, RASTER_SIZE);
  const previousTarget = renderer.getRenderTarget();
  const pixels = new Uint8Array(RASTER_SIZE * RASTER_SIZE * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, RASTER_SIZE, RASTER_SIZE, pixels);
  } finally {
    renderer.setRenderTarget(previousTarget);
    material.dispose();
    target.dispose();
  }

  const image = document.createElement("canvas");
  image.width = image.height = RASTER_SIZE;
  const context = image.getContext("2d");
  const data = context.createImageData(RASTER_SIZE, RASTER_SIZE);
  const rowSize = RASTER_SIZE * 4;
  for (let row = 0; row < RASTER_SIZE; row++) {
    const start = (RASTER_SIZE - 1 - row) * rowSize;
    data.data.set(pixels.subarray(start, start + rowSize), row * rowSize);
  }
  context.putImageData(data, 0, 0);
  return { image, west: center.x - half, north: center.z - half, span };
}

function drawPlayer(context) {
  context.save();
  context.translate(CENTER, CENTER);
  context.beginPath();
  context.moveTo(0, -10);
  context.lineTo(7, 7);
  context.lineTo(0, 4);
  context.lineTo(-7, 7);
  context.closePath();
  context.fillStyle = "#f8fcff";
  context.strokeStyle = "#101b24";
  context.lineWidth = 2.5;
  context.lineJoin = "round";
  context.stroke();
  context.fill();
  context.restore();
}

function drawScooter(context, x, y) {
  const fromCenter = Math.hypot(x - CENTER, y - CENTER);
  const edge = CENTER - 18;
  const offscreen = fromCenter > edge;
  if (offscreen) {
    const dx = (x - CENTER) / fromCenter;
    const dy = (y - CENTER) / fromCenter;
    x = CENTER + dx * edge;
    y = CENTER + dy * edge;
    context.save();
    context.translate(x, y);
    context.rotate(Math.atan2(dy, dx));
    context.beginPath();
    context.moveTo(12, -3.5);
    context.lineTo(17, 0);
    context.lineTo(12, 3.5);
    context.closePath();
    context.fillStyle = SCOOTER_COLOR;
    context.fill();
    context.restore();
  } else {
    const dx = x - CENTER;
    const dy = y - CENTER;
    const separation = fromCenter;
    if (separation < 21) {
      const markerX = CENTER + (separation > 0.1 ? dx / separation * 21 : 21);
      const markerY = CENTER + (separation > 0.1 ? dy / separation * 21 : 0);
      context.fillStyle = SCOOTER_COLOR;
      context.beginPath();
      context.arc(x, y, 2.1, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(markerX, markerY);
      context.strokeStyle = SCOOTER_COLOR;
      context.lineWidth = 1;
      context.stroke();
      x = markerX;
      y = markerY;
    }
  }

  context.save();
  context.translate(x, y);
  context.beginPath();
  context.arc(0, 0, 10, 0, Math.PI * 2);
  context.fillStyle = "#14232d";
  context.fill();
  context.strokeStyle = SCOOTER_COLOR;
  context.lineWidth = 1.25;
  context.stroke();

  context.beginPath();
  context.arc(-4, 3, 1.35, 0, Math.PI * 2);
  context.moveTo(5.7, 3);
  context.arc(4.35, 3, 1.35, 0, Math.PI * 2);
  context.moveTo(-4, 1.6);
  context.lineTo(2.7, 1.6);
  context.lineTo(0.7, -5);
  context.lineTo(3.5, -5);
  context.strokeStyle = SCOOTER_COLOR;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.stroke();
  context.restore();
}

export function MiniMap({ canvasRef }) {
  return (
    <figure className="minimap" aria-label="City minimap">
      <canvas
        ref={canvasRef}
        width={384}
        height={384}
        role="img"
        aria-label="The map rotates so forward is up. White arrow: player. Teal icon: parked scooter."
      />
      <span className="minimap-compass" aria-hidden="true">
        <span className="minimap-north">N</span>
      </span>
    </figure>
  );
}

export function MiniMapRenderer({ city, canvasRef }) {
  const renderer = useThree((state) => state.gl);
  const raster = useRef(null);
  const view = useRef({ player: new Vector3(), scooter: new Vector3() });

  useEffect(() => {
    if (raster.current?.city === city) return;
    raster.current = { city, ...rasterizeCity(renderer, city) };
  }, [city, renderer]);

  useFrame(() => {
    const canvas = canvasRef.current;
    const map = raster.current;
    const { cameraAnchor, scooterAnchor, heading, isMounted } = useGameStore.getState();
    if (!canvas || !map || !cameraAnchor?.parent) return;

    const context = canvas.getContext("2d");
    const state = view.current;
    const player = cameraAnchor.getWorldPosition(state.player);
    // The raster points north (-Z) at the top, while a heading of zero faces +Z.
    const rotation = heading - Math.PI;
    canvas.parentElement.style.setProperty("--minimap-rotation", `${rotation}rad`);

    const scale = canvas.width / MAP_SIZE;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = MAP_BACKGROUND;
    context.fillRect(0, 0, MAP_SIZE, MAP_SIZE);
    context.save();
    context.translate(CENTER, CENTER);
    context.rotate(rotation);
    context.drawImage(
      map.image,
      (map.west - player.x) * PIXELS_PER_UNIT,
      (map.north - player.z) * PIXELS_PER_UNIT,
      map.span * PIXELS_PER_UNIT, map.span * PIXELS_PER_UNIT,
    );
    context.restore();

    if (!isMounted && scooterAnchor?.parent) {
      const scooter = scooterAnchor.getWorldPosition(state.scooter);
      const x = (scooter.x - player.x) * PIXELS_PER_UNIT;
      const z = (scooter.z - player.z) * PIXELS_PER_UNIT;
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      drawScooter(
        context,
        CENTER + x * cos - z * sin,
        CENTER + x * sin + z * cos,
      );
    }
    drawPlayer(context);
  }, -0.5);

  return null;
}
