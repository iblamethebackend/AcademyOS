import { useEffect, useMemo } from "react";
import {
  BoxGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Matrix4,
  Vector3,
  Euler,
  Quaternion,
  Float32BufferAttribute,
  Color,
  type BufferGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { campus, obstacles, trees, benches, type Building } from "./demo";

// Bake static architecture into one vertex-coloured mesh. No per-window draw calls.
function buildSite() {
  const parts: BufferGeometry[] = [];
  let frame = new Matrix4();
  const cube = new BoxGeometry(),
    round = new CylinderGeometry(1, 1, 1, 20),
    foliage = new DodecahedronGeometry(1, 0);
  function shape(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    rotation = 0,
    source: BufferGeometry = cube,
  ) {
    const geo = source.index ? source.toNonIndexed() : source.clone();
    const matrix = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(rotation, 0, 0)),
      new Vector3(w, h, d),
    );
    geo.applyMatrix4(matrix.premultiply(frame));
    geo.deleteAttribute("uv");
    const c = new Color(color),
      rgb = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = c.r;
      rgb[i + 1] = c.g;
      rgb[i + 2] = c.b;
    }
    geo.setAttribute("color", new Float32BufferAttribute(rgb, 3));
    parts.push(geo);
  }
  const stone = "#e0d7c6",
    trim = "#f7f1e3",
    glass = "#526c68",
    wood = "#996f52",
    roof = "#996951";
  shape(0, -0.28, 0, 71, 0.55, 51, "#98aa88");
  shape(0, 0.008, 0, 69, 0.035, 4, "#cbc7b9");
  shape(0, 0.025, 0, 10, 0.05, 10, "#d9cfba", 0, round);
  for (const b of campus) {
    const [x, z] = b.position,
      [w, h, d] = b.dimensions;
    const end = b.entrance[1];
    shape(x, 0.018, end / 2, 3.2, 0.04, Math.abs(end) + 3.5, "#d6cdba");
    frame = new Matrix4().makeRotationY(b.rotation).setPosition(x, 0, z);
    if (b.id === "sports") {
      shape(0, 0.045, 0, w, 0.08, d, "#ad8871");
      shape(0, 0.096, 0, w - 1.6, 0.04, d - 1.6, "#76936d");
      for (const sign of [-1, 1]) {
        shape(0, 0.126, sign * 6.5, 13, 0.025, 0.09, trim);
        shape(sign * 6.5, 0.126, 0, 0.09, 0.025, 13, trim);
        shape(0, 1.55, sign * 6.5, 3, 0.09, 0.09, trim);
        for (const dx of [-1.45, 1.45])
          shape(dx, 0.8, sign * 6.5, 0.09, 1.55, 0.09, trim);
      }
      shape(0, 0.125, 0, 13, 0.025, 0.08, trim);
      shape(0, 0.13, 0, 1.38, 0.03, 1.38, trim, 0, round);
      shape(0, 0.15, 0, 1.27, 0.02, 1.27, "#76936d", 0, round);
    } else {
      shape(0, 0.19, 0, w + 0.4, 0.38, d + 0.4, "#bcb5a7");
      shape(0, h / 2 + 0.2, 0, w, h, d, stone);
      const floors = h > 5.8 ? 2 : 1,
        bays = b.id === "library" ? 5 : 6;
      for (const side of [-1, 1])
        for (let floor = 0; floor < floors; floor++) {
          const wy = 1.9 + floor * 2.9;
          for (let i = 0; i < bays; i++) {
            const wx = ((i + 0.5 - bays / 2) * (w - 1)) / bays;
            if (side === 1 && Math.abs(wx) < 1.6 && floor === 0) continue;
            shape(wx, wy, side * (d / 2 + 0.04), 1.43, 1.95, 0.12, trim);
            shape(wx, wy, side * (d / 2 + 0.12), 1.18, 1.66, 0.07, glass);
            shape(wx, wy, side * (d / 2 + 0.17), 0.075, 1.68, 0.04, "#dacbb4");
            shape(
              wx,
              wy - 0.99,
              side * (d / 2 + 0.11),
              1.56,
              0.12,
              0.23,
              "#bdb19c",
            );
          }
          for (const dx of [-1, 1])
            for (const dz of [-2.2, 0, 2.2]) {
              shape(dx * (w / 2 + 0.05), wy, dz, 0.13, 1.9, 1.48, trim);
              shape(dx * (w / 2 + 0.13), wy, dz, 0.06, 1.65, 1.22, glass);
            }
        }
      shape(0, h + 0.17, 0, w + 0.6, 0.25, d + 0.6, trim);
      if (b.id === "hall" || b.id === "library") {
        for (const side of [-1, 1])
          shape(
            0,
            h + 0.72,
            side * (d / 4 + 0.08),
            w + 0.85,
            0.22,
            d * 0.54,
            roof,
            side * 0.24,
          );
        shape(0, h + 1.23, 0, w + 0.85, 0.16, 0.19, roof);
      } else {
        shape(0, h + 0.39, 0, w + 0.8, 0.24, d + 0.8, "#79847a");
        if (b.id === "science")
          for (let i = 0; i < 4; i++)
            shape(-3 + i * 2, h + 0.65, -1, 1.8, 0.16, 2.2, "#526564", -0.1);
        else
          for (let i = 0; i < 4; i++)
            shape(-3 + i * 2, h + 0.65, 0, 1.45, 0.4, 4, "#94a29a", -0.15);
      }
      if (b.id === "hall") {
        // A projecting central pavilion and raised clock identify the administration entrance.
        shape(0, h + 0.55, d / 2 - 0.45, 3.8, 2.35, 1.45, stone);
        shape(0, h + 1.8, d / 2 - 0.45, 4.1, 0.18, 1.7, trim);
        shape(
          0,
          h + 0.62,
          d / 2 + 0.34,
          0.75,
          0.1,
          0.75,
          "#756e61",
          Math.PI / 2,
          round,
        );
        shape(
          0,
          h + 0.62,
          d / 2 + 0.41,
          0.62,
          0.09,
          0.62,
          trim,
          Math.PI / 2,
          round,
        );
        shape(0, h + 0.81, d / 2 + 0.48, 0.07, 0.39, 0.04, glass);
        shape(0.14, h + 0.62, d / 2 + 0.49, 0.32, 0.07, 0.04, glass);
      }
      if (b.id === "library") {
        // A shaded reading terrace along the side of the low library wing.
        shape(w / 2 + 1, 0.05, 0, 2, 0.1, d, "#c9beaa");
        for (const dz of [-3, 0, 3])
          shape(w / 2 + 1.8, 1.35, dz, 0.14, 2.7, 0.14, wood);
        for (let dz = -3.7; dz <= 3.7; dz += 0.55)
          shape(w / 2 + 0.95, 2.72, dz, 2.1, 0.15, 0.17, wood);
      }
      if (floors === 2) shape(0, 3.35, 0, w + 0.13, 0.15, d + 0.13, trim);
      shape(0, 1.35, d / 2 + 0.12, 2.12, 2.7, 0.18, wood);
      shape(0, 1.52, d / 2 + 0.24, 1.78, 2.3, 0.09, glass);
      shape(0, 1.45, d / 2 + 0.31, 0.09, 2.5, 0.05, trim);
      shape(
        0,
        2.98,
        d / 2 + 0.89,
        3.65,
        0.23,
        2.05,
        b.id === "arts" ? roof : trim,
      );
      for (const dx of [-1.59, 1.59])
        shape(dx, 1.5, d / 2 + 1.62, 0.16, 2.9, 0.16, wood);
      shape(0, 0.08, d / 2 + 0.88, 3.8, 0.16, 2.15, "#c6beaf");
      if (b.id === "arts")
        for (let i = 0; i < 7; i++)
          shape(
            -w / 2 + 0.38 + i * 0.4,
            2.3,
            d / 2 + 0.3,
            0.13,
            4.2,
            0.35,
            wood,
          );
    }
    frame = new Matrix4();
  }
  trees.forEach(([x, z], i) => {
    shape(x, 1.45, z, 0.26, 2.9, 0.26, wood, 0, round);
    shape(
      x,
      3.15,
      z,
      1.65,
      2.1,
      1.52,
      i % 2 ? "#728c69" : "#839572",
      0.12,
      foliage,
    );
    shape(x + 0.65, 3.48, z - 0.3, 1.13, 1.45, 1.12, "#97a982", -0.25, foliage);
  });
  // Low planting beds frame the common green without obstructing the walking routes.
  for (const [x, z] of [
    [-8, -5],
    [10, 4],
    [-27, 6],
    [4, 12],
    [-5, -16],
  ]) {
    shape(x, 0.13, z, 3.6, 0.24, 1.4, "#acaa94");
    shape(x, 0.28, z, 3.4, 0.12, 1.2, "#817b60");
    for (let i = -1; i <= 1; i++)
      shape(
        x + i,
        0.49,
        z,
        0.65,
        0.42,
        0.51,
        i === 0 ? "#738766" : "#8b9b70",
        0,
        foliage,
      );
  }
  for (const [x, z] of benches) {
    for (const dx of [-0.86, 0.86])
      shape(x + dx, 0.24, z, 0.18, 0.48, 0.65, "#736c61");
    for (const dz of [-0.22, 0, 0.22])
      shape(x, 0.5, z + dz, 2.4, 0.13, 0.17, wood);
    shape(x, 0.85, z + 0.32, 2.4, 0.34, 0.09, wood);
  }
  for (const z of [-23.5, 23.5]) shape(0, 0.5, z, 68, 1, 0.45, "#a4ad93");
  for (const x of [-33.5, 33.5]) shape(x, 0.5, 0, 0.45, 1, 47, "#a4ad93");
  const mesh = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  [cube, round, foliage].forEach((g) => g.dispose());
  return mesh;
}
export function Environment({ near }: { near: Building | null }) {
  const geometry = useMemo(buildSite, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <>
      <mesh geometry={geometry} receiveShadow castShadow>
        <meshStandardMaterial vertexColors roughness={0.94} />
      </mesh>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[36, 0.3, 26]} position={[0, -0.3, 0]} />
        {obstacles.map((o) => (
          <CuboidCollider
            key={o.x + ":" + o.z}
            args={[o.w / 2, o.h / 2, o.d / 2]}
            position={[o.x, o.h / 2, o.z]}
          />
        ))}
      </RigidBody>
      {near && (
        <mesh
          position={[near.entrance[0], 0.085, near.entrance[1]]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[0.89, 1.04, 48]} />
          <meshBasicMaterial color="#ae593e" />
        </mesh>
      )}
    </>
  );
}
