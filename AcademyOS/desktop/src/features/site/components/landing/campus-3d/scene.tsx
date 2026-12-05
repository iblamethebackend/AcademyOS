"use client";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  type RefObject,
} from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Billboard } from "@react-three/drei/core/Billboard";
import { Physics } from "@react-three/rapier";
import { CanvasTexture, SRGBColorSpace, WebGLRenderer } from "three";
import { campus, type Building } from "./demo";
import { Environment } from "./environment";
import { Character } from "./character";
import type { WalkInput } from "./input";

function Sign({ building: b }: { building: Building }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#33483d";
    ctx.fillRect(0, 0, 512, 96);
    ctx.fillStyle = "#fffaf0";
    ctx.font = "500 46px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.name, 256, 48, 474);
    const image = new CanvasTexture(canvas);
    image.colorSpace = SRGBColorSpace;
    return image;
  }, [b]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <group position={[b.entrance[0] + 2.35, 0, b.entrance[1]]}>
      <mesh position={[0, 0.77, 0]}>
        <boxGeometry args={[0.09, 1.54, 0.09]} />
        <meshStandardMaterial color="#696357" />
      </mesh>
      <Billboard position={[0, 1.62, 0]} lockX lockZ>
        <mesh>
          <planeGeometry args={[2.7, 0.5]} />
          <meshBasicMaterial map={texture} />
        </mesh>
      </Billboard>
    </group>
  );
}
function Ready({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}
function ContextMonitor({ onError }: { onError: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const lost = (e: Event) => {
      e.preventDefault();
      onError();
    };
    gl.domElement.addEventListener("webglcontextlost", lost);
    return () => gl.domElement.removeEventListener("webglcontextlost", lost);
  }, [gl, onError]);
  return null;
}
export default function CampusScene({
  input,
  near,
  onNear,
  paused,
  visible,
  reduced,
  onReady,
  onError,
  software,
  onContextLost,
}: {
  software: boolean;
  onContextLost: () => void;
  input: RefObject<WalkInput>;
  near: Building | null;
  onNear: (b: Building | null) => void;
  paused: boolean;
  visible: boolean;
  reduced: boolean;
  onReady: () => void;
  onError: () => void;
}) {
  const lightMode = useMemo(
    () =>
      matchMedia("(pointer:coarse)").matches ||
      navigator.hardwareConcurrency <= 4,
    [],
  );
  const createRenderer = useCallback(
    async ({ canvas }: { canvas: EventTarget }) => {
      if (!(canvas instanceof HTMLCanvasElement))
        throw new Error("Campus walk requires a browser canvas");
      if (!software) {
        try {
          const context = canvas.getContext("webgl2", {
            alpha: false,
            antialias: !lightMode,
            powerPreference: "default",
          });
          if (context) return new WebGLRenderer({ canvas, context });
        } catch (error) {
          console.warn(
            "Campus graphics initialization failed; switching to compatibility mode.",
            error,
          );
        }
      }
      try {
        const { createCompatibilityRenderer } = await import(
          "./compatibility-renderer"
        );
        return createCompatibilityRenderer(canvas);
      } catch (error) {
        onError();
        throw error;
      }
    },
    [software, lightMode, onError],
  );
  return (
    <Canvas
      shadows={!lightMode}
      dpr={[1, lightMode ? 1 : 1.5]}
      frameloop={visible ? "always" : "never"}
      gl={createRenderer}
      camera={{ position: [2, 4, 8], fov: 52, near: 0.12, far: 145 }}
    >
      <color attach="background" args={["#edece4"]} />
      <fog attach="fog" args={["#edece4", 65, 150]} />
      <hemisphereLight args={["#fff9e9", "#b8baa3", 1.8]} />
      <directionalLight
        position={[-27, 43, 28]}
        intensity={2.1}
        color="#fff2db"
        castShadow={!lightMode}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={37}
        shadow-camera-bottom={-37}
        shadow-camera-far={105}
        shadow-normalBias={0.045}
      />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.58, 0]}
        receiveShadow
      >
        <planeGeometry args={[300, 300]} />
        <meshStandardMaterial color="#b2bba3" />
      </mesh>
      <ContextMonitor onError={onContextLost} />
      <Suspense fallback={null}>
        <Physics
          paused={paused || !visible}
          timeStep={1 / 60}
          gravity={[0, -18, 0]}
        >
          <Environment near={near} />
          {campus.map((b) => (
            <Sign key={b.id} building={b} />
          ))}
          <Character
            input={input}
            paused={paused}
            reduced={reduced}
            onNear={onNear}
          />
          <Ready onReady={onReady} />
        </Physics>
      </Suspense>
    </Canvas>
  );
}
