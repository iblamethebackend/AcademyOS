import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CapsuleCollider,
  RigidBody,
  useBeforePhysicsStep,
  type RapierRigidBody,
} from "@react-three/rapier";
import { Box3, Group, MathUtils, Ray, Vector3 } from "three";
import { nearby, obstacles, type Building } from "./demo";
import { initialInput, type WalkInput } from "./input";

function Limb({ arm = false }: { arm?: boolean }) {
  return (
    <>
      <mesh position={[0, arm ? -0.22 : -0.24, 0]} castShadow>
        <capsuleGeometry
          args={[arm ? 0.085 : 0.105, arm ? 0.27 : 0.33, 4, 8]}
        />
        <meshStandardMaterial color={arm ? "#708378" : "#4e5554"} />
      </mesh>
      <mesh
        position={[0, arm ? -0.46 : -0.52, arm ? 0 : -0.045]}
        castShadow
        scale={arm ? [0.08, 0.11, 0.08] : [0.115, 0.09, 0.18]}
      >
        <sphereGeometry args={[1, 10, 8]} />
        <meshStandardMaterial color={arm ? "#bc9379" : "#554d46"} />
      </mesh>
    </>
  );
}
export function Character({
  input,
  paused,
  reduced,
  onNear,
}: {
  input: RefObject<WalkInput>;
  paused: boolean;
  reduced: boolean;
  onNear: (b: Building | null) => void;
}) {
  const body = useRef<RapierRigidBody>(null),
    model = useRef<Group>(null),
    la = useRef<Group>(null),
    ra = useRef<Group>(null),
    ll = useRef<Group>(null),
    rl = useRef<Group>(null);
  const phase = useRef(0),
    stride = useRef(0),
    speed = useRef(0),
    heading = useRef(0),
    previous = useRef<Building | null>(null),
    reset = useRef(-1);
  const cameraRig = useMemo(
    () => ({
      target: new Vector3(),
      offset: new Vector3(),
      eye: new Vector3(),
      hit: new Vector3(),
      ray: new Ray(),
      walls: obstacles
        .filter((o) => o.h > 3)
        .map(
          (o) =>
            new Box3(
              new Vector3(o.x - o.w / 2 - 0.25, 0, o.z - o.d / 2 - 0.25),
              new Vector3(
                o.x + o.w / 2 + 0.25,
                o.h + 1.6,
                o.z + o.d / 2 + 0.25,
              ),
            ),
        ),
    }),
    [],
  );
  useBeforePhysicsStep(() => {
    if (!body.current) return;
    const { keys, yaw } = input.current;
    const pressed = (a: string, b: string) =>
      Number(keys.has(a) || keys.has(b));
    let x = pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft"),
      z = pressed("KeyS", "ArrowDown") - pressed("KeyW", "ArrowUp");
    const length = Math.hypot(x, z);
    speed.current =
      paused || !length
        ? 0
        : keys.has("ShiftLeft") || keys.has("ShiftRight")
          ? 6.4
          : 3.6;
    x = (x / (length || 1)) * speed.current;
    z = (z / (length || 1)) * speed.current;
    const vx = x * Math.cos(yaw) + z * Math.sin(yaw),
      vz = z * Math.cos(yaw) - x * Math.sin(yaw);
    if (speed.current) heading.current = Math.atan2(-vx, -vz);
    body.current.setLinvel({ x: vx, y: body.current.linvel().y, z: vz }, true);
  });
  useFrame(({ camera }, delta) => {
    if (!body.current || !model.current) return;
    const dt = Math.min(delta, 0.08),
      ctl = input.current,
      restarting = reset.current !== ctl.reset;
    if (restarting) {
      reset.current = ctl.reset;
      body.current.setTranslation({ x: 2, y: 0.91, z: 1 }, true);
      body.current.setLinvel({ x: 0, y: 0, z: 0 }, true);
      Object.assign(ctl, {
        yaw: 0,
        pitch: initialInput().pitch,
        distance: 6.2,
      });
      heading.current = 0;
    }
    const p = body.current.translation(),
      place = nearby(p.x, p.z);
    if (place !== previous.current) {
      previous.current = place;
      onNear(place);
    }
    const angle = heading.current - model.current.rotation.y;
    model.current.rotation.y +=
      Math.atan2(Math.sin(angle), Math.cos(angle)) * (1 - Math.exp(-dt * 14));
    stride.current = MathUtils.damp(
      stride.current,
      paused ? 0 : speed.current,
      15,
      dt,
    );
    phase.current += dt * (stride.current > 4 ? 11 : 7.7);
    const swing =
      Math.sin(phase.current) * Math.min(0.8, stride.current * 0.16);
    if (ll.current && rl.current && la.current && ra.current) {
      ll.current.rotation.x = swing;
      rl.current.rotation.x = -swing;
      la.current.rotation.x = -swing * 0.8;
      ra.current.rotation.x = swing * 0.8;
    }
    model.current.position.y =
      -0.88 +
      (reduced
        ? 0
        : Math.abs(Math.cos(phase.current)) * stride.current * 0.008 +
          Math.sin(phase.current * 0.55) * 0.009);
    const rig = cameraRig;
    rig.target.set(p.x, p.y + 0.57, p.z);
    rig.offset.set(
      Math.sin(ctl.yaw) * Math.cos(ctl.pitch),
      Math.sin(ctl.pitch),
      Math.cos(ctl.yaw) * Math.cos(ctl.pitch),
    );
    rig.ray.set(rig.target, rig.offset);
    let distance = ctl.distance;
    for (const box of rig.walls) {
      if (rig.ray.intersectBox(box, rig.hit))
        distance = Math.min(
          distance,
          Math.max(0.5, rig.target.distanceTo(rig.hit) - 0.24),
        );
    }
    rig.eye.copy(rig.target).addScaledVector(rig.offset, distance);
    if (restarting || reduced || distance < ctl.distance)
      camera.position.copy(rig.eye);
    else camera.position.lerp(rig.eye, 1 - Math.exp(-dt * 12));
    camera.lookAt(rig.target);
  });
  return (
    <RigidBody
      ref={body}
      position={[2, 0.91, 1]}
      colliders={false}
      enabledRotations={[false, false, false]}
      canSleep={false}
      ccd
    >
      <CapsuleCollider args={[0.51, 0.365]} friction={0} restitution={0} />
      <group ref={model} position={[0, -0.88, 0]}>
        <group ref={ll} position={[-0.125, 0.61, 0]}>
          <Limb />
        </group>
        <group ref={rl} position={[0.125, 0.61, 0]}>
          <Limb />
        </group>
        <mesh castShadow position={[0, 1.02, 0]} scale={[0.27, 0.39, 0.17]}>
          <sphereGeometry args={[1, 14, 12]} />
          <meshStandardMaterial color="#60776b" />
        </mesh>
        <mesh position={[0, 1.38, 0]}>
          <cylinderGeometry args={[0.1, 0.1, 0.16, 10]} />
          <meshStandardMaterial color="#b98c70" />
        </mesh>
        <mesh
          castShadow
          position={[0, 1.57, -0.015]}
          scale={[0.158, 0.208, 0.16]}
        >
          <sphereGeometry args={[1, 14, 12]} />
          <meshStandardMaterial color="#c2997e" />
        </mesh>
        <mesh position={[0, 1.69, 0.005]} scale={[0.164, 0.12, 0.167]}>
          <sphereGeometry args={[1, 14, 9]} />
          <meshStandardMaterial color="#4c4039" />
        </mesh>
        <mesh position={[0, 1.57, -0.16]} scale={[0.043, 0.05, 0.041]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial color="#bb9077" />
        </mesh>
        <group ref={la} position={[-0.25, 1.27, 0]}>
          <Limb arm />
        </group>
        <group ref={ra} position={[0.25, 1.27, 0]}>
          <Limb arm />
        </group>
      </group>
    </RigidBody>
  );
}
