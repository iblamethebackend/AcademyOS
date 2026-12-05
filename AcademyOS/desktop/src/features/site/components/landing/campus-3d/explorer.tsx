"use client";
import dynamic from "next/dynamic";
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type PointerEvent,
} from "react";
import { CampusMap } from "@/features/site/components/landing/campus-map";
import { RainbowLoader } from "@/shared/ui/rainbow-loader";
import { type Building } from "./demo";
import { initialInput, movementKeys } from "./input";
import "./explorer.css";

const Scene = dynamic(() => import("./scene"), { ssr: false });
class RenderBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Info({
  building,
  onClose,
}: {
  building: Building;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="cx-dialog"
      aria-labelledby="cx-info-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <small>Greenfield School · Sample campus</small>
          <h3 id="cx-info-title">{building.name}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close building information"
        >
          ×
        </button>
      </header>
      <h4>Departments</h4>
      <p>{building.departments.join(" · ")}</p>
      <h4>People</h4>
      <ul>
        {building.people.map(([name, role]) => (
          <li key={name}>
            <strong>{name}</strong>
            <span>{role}</span>
          </li>
        ))}
      </ul>
      <h4>Facilities</h4>
      <p>{building.facilities.join(" · ")}</p>
    </dialog>
  );
}
const directions = [
  ["ArrowUp", "Forward", "↑"],
  ["ArrowLeft", "Left", "←"],
  ["ArrowDown", "Backward", "↓"],
  ["ArrowRight", "Right", "→"],
];
export function CampusExplorer() {
  const root = useRef<HTMLDivElement>(null),
    surface = useRef<HTMLDivElement>(null),
    start = useRef<HTMLButtonElement>(null);
  const input = useRef(initialInput()),
    drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [active, setActive] = useState(false),
    [ready, setReady] = useState(false),
    [failed, setFailed] = useState(false),
    [software, setSoftware] = useState(false),
    [directory, setDirectory] = useState(false);
  const [visible, setVisible] = useState(true),
    [reduced, setReduced] = useState(false),
    [full, setFull] = useState(false),
    [canFull, setCanFull] = useState(false);
  const [near, setNear] = useState<Building | null>(null),
    [panel, setPanel] = useState<Building | null>(null);
  const onReady = useCallback(() => {
    setReady(true);
    surface.current?.focus({ preventScroll: true });
  }, []);
  const clear = useCallback(() => {
    input.current.keys.clear();
    drag.current = null;
  }, []);
  const onError = useCallback(() => {
    clear();
    setFailed(true);
    setActive(false);
    setReady(false);
    setNear(null);
    setPanel(null);
    setDirectory(true);
  }, [clear]);
  useEffect(() => {
    const el = root.current!,
      mq = matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;
    const sync = () => {
      setVisible(inView && !document.hidden);
      if (!inView || document.hidden) clear();
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(el);
    const preference = () => setReduced(mq.matches);
    preference();
    mq.addEventListener("change", preference);
    const fullscreen = () => setFull(document.fullscreenElement === el);
    setCanFull(document.fullscreenEnabled);
    document.addEventListener("fullscreenchange", fullscreen);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", clear);
    return () => {
      observer.disconnect();
      mq.removeEventListener("change", preference);
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("fullscreenchange", fullscreen);
      window.removeEventListener("blur", clear);
    };
  }, [clear]);
  useEffect(() => {
    const el = surface.current;
    if (!el || !ready || panel) return;
    function wheel(e: WheelEvent) {
      if (document.activeElement !== el) return;
      e.preventDefault();
      input.current.distance = Math.max(
        3,
        Math.min(10, input.current.distance + e.deltaY * 0.009),
      );
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [ready, panel]);
  function leave() {
    clear();
    setActive(false);
    setReady(false);
    setPanel(null);
    setNear(null);
    if (document.fullscreenElement === root.current)
      void document.exitFullscreen().catch(() => {});
    requestAnimationFrame(() => start.current?.focus({ preventScroll: true }));
  }
  function launch() {
    setSoftware(false);
    clear();
    input.current = initialInput();
    setDirectory(false);
    setFailed(false);
    setActive(true);
  }
  function inspect() {
    if (near && ready) {
      clear();
      setPanel(near);
    }
  }
  function close() {
    setPanel(null);
    surface.current?.focus({ preventScroll: true });
    requestAnimationFrame(() =>
      surface.current?.focus({ preventScroll: true }),
    );
  }
  function pointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!ready || panel || !e.isPrimary || e.button !== 0) return;
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  return (
    <div
      className="cx"
      ref={root}
      role="region"
      aria-label="3D campus explorer"
    >
      <div className={"cx-viewport" + (active ? " is-playing" : "")}>
        {!active && <div className="cx-poster" aria-hidden="true" />}
        {active && (
          <div
            ref={surface}
            className="cx-play"
            tabIndex={0}
            role="application"
            aria-label="Campus walk. Use WASD or arrow keys to move, drag to look, and press E at an entrance."
            onBlur={clear}
            onKeyDown={(e) => {
              if (panel || !ready || e.ctrlKey || e.altKey || e.metaKey) return;
              if (movementKeys.includes(e.code)) {
                e.preventDefault();
                input.current.keys.add(e.code);
              }
              if (e.code === "KeyE" && !e.repeat) {
                e.preventDefault();
                inspect();
              }
            }}
            onKeyUp={(e) => {
              if (movementKeys.includes(e.code)) {
                e.preventDefault();
                input.current.keys.delete(e.code);
              }
            }}
            onPointerDown={pointerDown}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              input.current.yaw -= (e.clientX - d.x) * 0.006;
              input.current.pitch = Math.max(
                0.19,
                Math.min(0.89, input.current.pitch + (e.clientY - d.y) * 0.004),
              );
              d.x = e.clientX;
              d.y = e.clientY;
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
          >
            <RenderBoundary onError={onError}>
              <Scene
                key={String(software)}
                software={software}
                onContextLost={() => {
                  clear();
                  setPanel(null);
                  setNear(null);
                  setReady(false);
                  setSoftware(true);
                }}
                input={input}
                near={near}
                onNear={setNear}
                paused={!!panel}
                visible={visible}
                reduced={reduced}
                onReady={onReady}
                onError={onError}
              />
            </RenderBoundary>
          </div>
        )}
        <header className="cx-title">
          <strong>Greenfield School</strong>
          <small>Interactive campus demo</small>
        </header>
        {!active ? (
          <div className="cx-start">
            {failed && (
              <p role="status">
                The campus walk couldn’t finish loading. Retry the walk or
                choose a building in the directory below.
              </p>
            )}
            <button type="button" ref={start} onClick={launch}>
              {failed ? "Retry 3D" : "Explore Campus"}{" "}
              <span aria-hidden="true">→</span>
            </button>
          </div>
        ) : (
          <>
            <div className="cx-tools">
              {canFull && (
                <button
                  onClick={() => {
                    const promise = full
                      ? document.exitFullscreen()
                      : root.current?.requestFullscreen();
                    void promise?.catch(() => setCanFull(false));
                  }}
                >
                  {full ? "Exit fullscreen" : "Fullscreen"}
                </button>
              )}
              <button
                onClick={() => {
                  clear();
                  input.current.reset++;
                  surface.current?.focus();
                }}
              >
                Reset view
              </button>
              <button onClick={leave}>End walk</button>
            </div>
            {!ready && (
              <div className="cx-loading" role="status">
                <RainbowLoader size="section" />
                Preparing the campus…
              </div>
            )}
            {ready && (
              <>
                <div
                  className="cx-pad"
                  role="group"
                  aria-label="Movement controls"
                >
                  {directions.map(([key, label, arrow]) => (
                    <button
                      key={key}
                      aria-label={"Move " + label.toLowerCase()}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        surface.current?.focus({ preventScroll: true });
                        e.currentTarget.setPointerCapture(e.pointerId);
                        input.current.keys.add(key);
                      }}
                      onLostPointerCapture={() =>
                        input.current.keys.delete(key)
                      }
                      onPointerUp={() => input.current.keys.delete(key)}
                    >
                      {arrow}
                    </button>
                  ))}
                </div>
                {near && !panel && (
                  <button className="cx-inspect" onClick={inspect}>
                    Explore {near.name} <kbd>E</kbd>
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>
      <footer>
        <span>
          {active
            ? "WASD / arrows to move · Drag to look · Shift to run · E to explore"
            : "Five campus locations · Fictional school data"}
        </span>
        <button
          aria-expanded={directory}
          onClick={() => {
            if (active) leave();
            setDirectory(!directory);
          }}
        >
          {directory ? "Hide directory" : "Campus directory"}
        </button>
      </footer>
      {directory && <CampusMap />}
      {panel && <Info building={panel} onClose={close} />}
    </div>
  );
}
