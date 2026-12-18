import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

function StaticFallback() {
  return (
    <div className="webgl-fallback" aria-label="Static representation of the NEXUS intelligence structure">
      <svg viewBox="0 0 400 400" fill="none" aria-hidden="true">
        <circle cx="200" cy="200" r="128" stroke="currentColor" strokeWidth="1" opacity=".35" />
        <circle cx="200" cy="200" r="92" stroke="currentColor" strokeWidth="1" opacity=".5" />
        <path d="M200 75 304 260 96 260 200 75Z" stroke="currentColor" strokeWidth="2" />
        <path d="m112 152 176 0-88 153-88-153Z" stroke="#9d8bff" opacity=".7" />
        <circle cx="200" cy="200" r="28" fill="#b8bec9" opacity=".2" stroke="#dce3eb" />
      </svg>
    </div>
  );
}

export default function IntelligenceScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const host = canvas.parentElement;
    if (!host) return;

    const mobile = window.matchMedia("(max-width: 700px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !mobile, powerPreference: "high-performance" });
    } catch {
      setFailed(true);
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.15 : 1.6));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x07080a, 0.055);
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
    camera.position.set(0, 0.05, mobile ? 9.7 : 8.2);

    const root = new THREE.Group();
    root.rotation.x = -0.1;
    scene.add(root);

    const darkMetal = new THREE.MeshPhysicalMaterial({
      color: 0x303641,
      metalness: 0.96,
      roughness: 0.2,
      clearcoat: 0.35,
      clearcoatRoughness: 0.24,
    });
    const brightMetal = new THREE.MeshPhysicalMaterial({
      color: 0xaeb8c6,
      metalness: 1,
      roughness: 0.15,
      clearcoat: 0.55,
      clearcoatRoughness: 0.12,
    });
    const violetMetal = new THREE.MeshStandardMaterial({ color: 0x7168a8, metalness: 0.9, roughness: 0.3, emissive: 0x151025, emissiveIntensity: 0.45 });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(mobile ? 1.18 : 1.36, mobile ? 1 : 2), darkMetal);
    core.scale.set(1, 1.23, 1);
    root.add(core);

    const coreEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(core.geometry, 18),
      new THREE.LineBasicMaterial({ color: 0xbac8d9, transparent: true, opacity: 0.46 }),
    );
    coreEdges.scale.copy(core.scale);
    root.add(coreEdges);

    const inner = new THREE.Mesh(new THREE.OctahedronGeometry(0.56, 0), brightMetal);
    inner.rotation.set(0.6, 0.35, 0.2);
    root.add(inner);

    const ringGroup = new THREE.Group();
    root.add(ringGroup);
    const ringSpecs = [
      { radius: 2.05, tube: 0.035, x: 1.12, y: 0.12, mat: brightMetal },
      { radius: 2.44, tube: 0.022, x: 0.18, y: 0.92, mat: violetMetal },
      { radius: 2.88, tube: 0.018, x: 0.72, y: -0.55, mat: darkMetal },
    ];
    ringSpecs.forEach((spec, index) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(spec.radius, spec.tube, 8, mobile ? 80 : 150), spec.mat);
      ring.rotation.set(spec.x, spec.y, index * 0.43);
      ringGroup.add(ring);
    });

    const shardGroup = new THREE.Group();
    root.add(shardGroup);
    const shardGeometry = new THREE.TetrahedronGeometry(0.16, 0);
    for (let i = 0; i < (mobile ? 8 : 14); i += 1) {
      const angle = (i / (mobile ? 8 : 14)) * Math.PI * 2;
      const radius = 1.78 + (i % 3) * 0.44;
      const shard = new THREE.Mesh(shardGeometry, i % 4 === 0 ? violetMetal : brightMetal);
      shard.position.set(Math.cos(angle) * radius, Math.sin(angle * 1.7) * 0.62, Math.sin(angle) * radius * 0.62);
      shard.rotation.set(angle, angle * 0.4, angle * 0.7);
      shard.scale.setScalar(0.6 + (i % 3) * 0.18);
      shardGroup.add(shard);
    }

    const nodePositions = [
      [-2.55, 1.42, -0.2], [2.45, 1.24, 0.1], [-2.32, -1.5, 0.4], [2.7, -1.1, -0.3], [0.1, 2.56, -0.5], [0.3, -2.62, 0.1],
    ];
    const linePositions: number[] = [];
    const nodeMaterial = new THREE.MeshStandardMaterial({ color: 0xc3ced9, metalness: 0.86, roughness: 0.26, emissive: 0x25374a, emissiveIntensity: 0.3 });
    nodePositions.forEach(([x, y, z], index) => {
      const node = new THREE.Mesh(new THREE.SphereGeometry(index % 2 ? 0.055 : 0.085, 10, 10), nodeMaterial);
      node.position.set(x, y, z);
      root.add(node);
      linePositions.push(0, 0, 0, x, y, z);
    });
    const connections = new THREE.BufferGeometry();
    connections.setAttribute("position", new THREE.Float32BufferAttribute(linePositions, 3));
    root.add(new THREE.LineSegments(connections, new THREE.LineBasicMaterial({ color: 0x7892ad, transparent: true, opacity: 0.22 })));

    const particleCount = mobile ? 230 : 620;
    const particlePositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      const radius = 3.3 + Math.random() * 7.2;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      particlePositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      particlePositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.62;
      particlePositions[i * 3 + 2] = radius * Math.cos(phi);
    }
    const particlesGeometry = new THREE.BufferGeometry();
    particlesGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    const particles = new THREE.Points(
      particlesGeometry,
      new THREE.PointsMaterial({ color: 0xaac9e4, size: mobile ? 0.017 : 0.022, transparent: true, opacity: 0.42, sizeAttenuation: true }),
    );
    scene.add(particles);

    scene.add(new THREE.HemisphereLight(0xb7dfff, 0x090a0d, 0.72));
    const key = new THREE.PointLight(0xd9eeff, 38, 16, 1.8);
    key.position.set(-4, 4, 5);
    scene.add(key);
    const violet = new THREE.PointLight(0x7e65ff, 32, 13, 2);
    violet.position.set(4, -2, 3);
    scene.add(violet);
    const rim = new THREE.PointLight(0x84c9e8, 26, 14, 2);
    rim.position.set(0, 2, -4);
    scene.add(rim);

    const pointer = new THREE.Vector2(0, 0);
    const pointerTarget = new THREE.Vector2(0, 0);
    let dragging = false;
    let dragX = 0;
    let manualY = 0;
    let active = true;
    let frame = 0;

    const pointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointerTarget.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerTarget.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      if (dragging) {
        const delta = event.clientX - dragX;
        manualY += delta * 0.006;
        dragX = event.clientX;
      }
    };
    const pointerDown = (event: PointerEvent) => { dragging = true; dragX = event.clientX; canvas.setPointerCapture?.(event.pointerId); };
    const pointerUp = () => { dragging = false; };
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerUp);

    const observer = new IntersectionObserver(([entry]) => { active = entry.isIntersecting; }, { threshold: 0.01 });
    observer.observe(canvas);

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(host);

    const clock = new THREE.Clock();
    const render = () => {
      frame = window.requestAnimationFrame(render);
      if (!active) return;
      const elapsed = clock.getElapsedTime();
      pointer.lerp(pointerTarget, 0.035);
      const scroll = Math.min(window.scrollY / Math.max(window.innerHeight, 1), 1.2);
      root.rotation.y += reduced ? 0 : 0.0014;
      root.rotation.y += (manualY + pointer.x * 0.22 - root.rotation.y) * 0.018;
      root.rotation.x += (-0.08 + pointer.y * 0.12 + scroll * 0.28 - root.rotation.x) * 0.025;
      ringGroup.rotation.z = reduced ? 0.18 : elapsed * 0.035;
      ringGroup.rotation.y = reduced ? 0.1 : elapsed * -0.025;
      shardGroup.rotation.y = reduced ? 0 : elapsed * -0.045;
      shardGroup.rotation.z = reduced ? 0 : elapsed * 0.018;
      particles.rotation.y = reduced ? 0 : elapsed * 0.005;
      camera.position.x += (pointer.x * 0.22 - camera.position.x) * 0.02;
      camera.position.y += (-pointer.y * 0.13 - scroll * 0.35 - camera.position.y) * 0.02;
      camera.lookAt(0, -scroll * 0.22, 0);
      root.position.y = -scroll * 0.3;
      root.scale.setScalar(1 - scroll * 0.1);
      renderer.render(scene, camera);
    };
    render();

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerUp);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose?.();
      });
      renderer.dispose();
    };
  }, []);

  if (failed) return <StaticFallback />;
  return <canvas ref={canvasRef} aria-label="Interactive metallic intelligence structure. Move or drag the pointer to rotate it." />;
}
