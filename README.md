# 🏙️ Little City

An interactive 3D browser application featuring a character, vehicle/scooter interactions, and real-time movement tracking across a custom-built low-poly city grid.

Live Demo: [little-city-fawn.vercel.app](https://little-city-fawn.vercel.app/)

---

## ✨ Features

- **Interactive 3D World:** Smooth third-person character movement and camera tracking in a custom city environment.
- **Vehicle & Scooter Mounting System:** Dynamically mount/unmount rideable vehicles (like e-scooters) seamlessly using keyboard or mobile/touch inputs.
- **Real-Time HUD & Telemetry:** Dynamic display tracking real-time speed ($\text{km/h}$) and world coordinates ($X, Y, Z$).
- **Optimized Performance:** Efficient mesh rendering and optimized collision boundaries designed to run smoothly on both desktop and mobile devices.

---

## 🎮 Controls

| Action | Keyboard / Mouse | Touch / Mobile |
| :--- | :--- | :--- |
| **Move** | `W` `A` `S` `D` / Arrow Keys | On-screen joystick / Touch drags |
| **Mount / Dismount Vehicle** | `F` | Tap **Ride** UI Button |
| **Camera Rotation** | Right-Click + Drag / Mouse Look | Touch Drag |

---

## 🛠️ Tech Stack

- **Framework:** [React](https://reactjs.org/) / [Vite](https://vitejs.dev/)
- **3D Engine:** [Three.js](https://threejs.org/) via [@react-three/fiber](https://docs.pmnd.rs/react-three-fiber/)
- **Helper Utilities:** [@react-three/drei](https://github.com/pmndrs/drei)
- **Physics Engine:** [@react-three/rapier](https://github.com/pmndrs/react-three-rapier)
- **State Management:** [Zustand](https://github.com/pmndrs/zustand)
- **Deployment:** [Vercel](https://vercel.app)

---

## 🚀 Getting Started

### Prerequisites

Ensure you have Node.js (v18 or higher) and npm/pnpm installed.

### Installation

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/your-username/little-city.git](https://github.com/your-username/little-city.git)
   cd little-city
