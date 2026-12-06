# 🏙️ Little City

An interactive 3D browser application featuring a character, vehicle/scooter interactions, and real-time movement tracking across a custom-built low-poly city grid.

Live Demo: [little-city-fawn.vercel.app](https://little-city-fawn.vercel.app/)

---

## ✨ Features

- **Interactive 3D World:** Smooth third-person character movement and camera tracking in a custom city environment.
- **Vehicle & Scooter Mounting System:** Dynamically mount/unmount rideable vehicles (like e-scooters) seamlessly using keyboard or mobile/touch inputs.
- **Real-Time HUD & Telemetry:** Dynamic display tracking real-time speed ($\text{km/h}$) and world coordinates ($X, Y, Z$).
- **Minimap:** The city scrolls and rotates around the player arrow so forward is always up. A teal marker shows the parked scooter while you are on foot, with an edge arrow if it is outside the map view.
- **Optimized Performance:** Efficient mesh rendering and optimized collision boundaries designed to run smoothly on both desktop and mobile devices.

---

## 🎮 Controls

| Action | Keyboard / Mouse | Touch / Mobile |
| :--- | :--- | :--- |
| **Walk** | `W` `A` `S` `D` / Arrow Keys | Touch the lower-left area and drag the floating joystick |
| **Run / Jump** | Hold `Shift` / press `Space` | Hold **Run** / tap **Jump** |
| **Drive** | `W` / `S` for throttle and brake/reverse, `A` / `D` to steer | Joystick up/down for throttle and brake/reverse, left/right to steer |
| **Mount / Dismount Vehicle** | `F` | Tap **Ride** or **Dismount** |
| **Orbit Camera** | Hold the left mouse button and drag | Drag the scene outside the controls, including while using the joystick |
| **Camera Zoom** | Mouse wheel | Two-finger pinch |

Walking directions follow the camera. While riding, the camera eases behind the scooter after you stop orbiting. Movement references include [Sketchbook](https://github.com/swift502/Sketchbook) and [ecctrl](https://github.com/pmndrs/ecctrl). The scooter's chase camera follows the same idea of gradually aligning with the vehicle as the [SuperTuxKart chase camera](https://github.com/supertuxkart/stk-code/blob/master/src/graphics/camera/camera_normal.cpp).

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
