import { useEffect, useRef, useState } from "react";
import { useGameStore } from "../store.js";
import { isTouchDevice, useTouchInput } from "../store/touchInput.js";

export default function TouchControls() {
  const [show, setShow] = useState(isTouchDevice);
  const isMounted = useGameStore((state) => state.isMounted);
  const zoneRef = useRef(null);
  const baseRef = useRef(null);
  const stickRef = useRef(null);
  const movement = useRef(null);
  const runPointer = useRef(null);

  useEffect(() => {
    const zone = zoneRef.current;
    const base = baseRef.current;
    const stick = stickRef.current;

    function startMove(event) {
      if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
      setShow(true);
      if (movement.current || !(event.target instanceof HTMLCanvasElement)) return;

      const bounds = zone.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return;

      event.preventDefault();
      event.stopPropagation();
      const half = base.offsetWidth / 2;
      const radius = Math.max(24, half - stick.offsetWidth / 2 - 4);
      movement.current = { id: event.pointerId, x, y, radius, target: event.target };
      base.style.left = `${Math.max(half, Math.min(bounds.width - half, x - bounds.left))}px`;
      base.style.top = `${Math.max(half, Math.min(bounds.height - half, y - bounds.top))}px`;
      base.dataset.active = "true";
      event.target.setPointerCapture(event.pointerId);
    }

    function move(event) {
      const active = movement.current;
      if (active?.id !== event.pointerId) return;

      const x = event.clientX - active.x;
      const y = event.clientY - active.y;
      const scale = active.radius / Math.max(active.radius, Math.hypot(x, y));
      const dx = x * scale;
      const dy = y * scale;
      stick.style.transform = `translate(${dx}px, ${dy}px)`;
      useTouchInput.getState().setMove({ x: dx / active.radius, z: -dy / active.radius });
    }

    function resetMove() {
      const active = movement.current;
      if (!active) return;
      movement.current = null;
      if (active.target.hasPointerCapture(active.id)) active.target.releasePointerCapture(active.id);
      base.style.removeProperty("left");
      base.style.removeProperty("top");
      delete base.dataset.active;
      stick.style.removeProperty("transform");
      useTouchInput.getState().setMove({ x: 0, z: 0 });
    }

    function endMove(event) {
      if (movement.current?.id === event.pointerId) resetMove();
    }

    function resetControls() {
      resetMove();
      runPointer.current = null;
      useTouchInput.getState().reset();
    }

    function hide() {
      if (document.hidden) resetControls();
    }

    document.addEventListener("pointerdown", startMove, { capture: true, passive: false });
    document.addEventListener("pointermove", move, { capture: true, passive: true });
    document.addEventListener("pointerup", endMove, true);
    document.addEventListener("pointercancel", endMove, true);
    document.addEventListener("lostpointercapture", endMove, true);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("blur", resetControls);
    return () => {
      document.removeEventListener("pointerdown", startMove, true);
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", endMove, true);
      document.removeEventListener("pointercancel", endMove, true);
      document.removeEventListener("lostpointercapture", endMove, true);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("blur", resetControls);
      resetControls();
    };
  }, []);

  function startRun(event) {
    if (event.button !== 0 || runPointer.current !== null) return;
    runPointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    useTouchInput.getState().setRunning(true);
  }

  function stopRun(event) {
    if (runPointer.current !== event.pointerId) return;
    runPointer.current = null;
    useTouchInput.getState().setRunning(false);
  }

  useEffect(() => {
    if (!isMounted) return;
    runPointer.current = null;
    useTouchInput.getState().setRunning(false);
  }, [isMounted]);

  return (
    <div className="touch-controls" data-visible={show}>
      <div ref={zoneRef} className="touch-move-zone" aria-hidden="true">
        <div ref={baseRef} className="touch-stick-base">
          <div ref={stickRef} className="touch-stick-knob" />
        </div>
      </div>

      <div className="touch-actions" aria-label="Touch controls">
        {!isMounted && (
          <button
            type="button"
            className="touch-action touch-run"
            onPointerDown={startRun}
            onPointerUp={stopRun}
            onPointerCancel={stopRun}
            onLostPointerCapture={stopRun}
            onKeyDown={(event) => {
              if (event.key === " " || event.key === "Enter") useTouchInput.getState().setRunning(true);
            }}
            onKeyUp={(event) => {
              if (event.key === " " || event.key === "Enter") useTouchInput.getState().setRunning(false);
            }}
            onBlur={() => {
              if (runPointer.current === null) useTouchInput.getState().setRunning(false);
            }}
          >
            Run
          </button>
        )}
        {!isMounted && (
          <button
            type="button"
            className="touch-action touch-jump"
            onClick={() => useTouchInput.getState().requestJump()}
          >
            Jump
          </button>
        )}
        <button
          type="button"
          className="touch-action touch-ride"
          onClick={() => useTouchInput.getState().requestRide()}
        >
          {isMounted ? "Dismount" : "Ride"}
        </button>
      </div>
    </div>
  );
}
