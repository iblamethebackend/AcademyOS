import type { Camera, Scene } from "three";
import { SVGRenderer } from "three/examples/jsm/renderers/SVGRenderer.js";

// Keep the same scene graph, camera and physics on devices without a GPU context.
export function createCompatibilityRenderer(canvas: HTMLCanvasElement) {
  const renderer = new SVGRenderer();
  renderer.setPrecision(1);
  const drawing = renderer.domElement;
  drawing.setAttribute("aria-hidden", "true");
  drawing.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  canvas.after(drawing);
  let lastFrame = -Infinity;
  return {
    domElement: canvas,
    setPixelRatio() {
      /* SVG scales in CSS pixels. */
    },
    setSize(width: number, height: number) {
      renderer.setSize(width, height);
    },
    render(scene: Scene, camera: Camera) {
      const now = performance.now();
      if (now - lastFrame < 40) return;
      lastFrame = now;
      renderer.render(scene, camera);
    },
    dispose() {
      drawing.remove();
    },
  };
}
