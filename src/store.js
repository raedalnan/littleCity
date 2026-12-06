import { create } from "zustand";

export const useGameStore = create((set) => ({
  isMounted: false,

  lastLocation: { x: 1, y: 2, z: 0 },
  targetPosition: { x: 0, y: 0, z: 0 },
  speed: 0,
  heading: 0,
  cameraAnchor: null,
  scooterAnchor: null,

  setIsMounted: (val) => set({ isMounted: val }),
  setLastLocation: (val) => set({ lastLocation: val }),
  setPlayerPose: (targetPosition, heading, speed, cameraAnchor) =>
    set({ targetPosition, heading, speed, cameraAnchor }),
}));
