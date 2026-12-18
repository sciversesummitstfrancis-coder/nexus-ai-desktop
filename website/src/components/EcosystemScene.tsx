import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const nodes = [
  { id: "models", position: [-1.9, 1.15, 0.25], color: 0x9fdcf4 },
  { id: "conversations", position: [1.75, 1.2, -0.15], color: 0xc4cad5 },
  { id: "local", position: [0, 0, 0.55], color: 0x9d8bff },
  { id: "data", position: [-1.65, -1.35, -0.1], color: 0xb6c7d8 },
  { id: "integrations", position: [1.85, -1.2, 0.2], color: 0x9fdcf4 },
] as const;

type EcosystemSceneProps = {
  selected: string;
  onSelect: (id: string) => void;
};

export default function EcosystemScene({ selected, onSelect }: EcosystemSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const materialsRef = useRef(new Map<string, THREE.MeshStandardMaterial>());
  const onSelectRef = useRef(onSelect);
  const [failed, setFailed] = useState(false);
  onSelectRef.current = onSelect;

  useEffect(() => {
    materialsRef.current.forEach((material, key) => {
      const active = key === selected;
      material.emissiveIntensity = active ? 1.25 : 0.25;
      material.roughness = active ? 0.16 : 0.32;
    });
  }, [selected]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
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
    renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.1 : 1.45));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x07090c, 0.085);
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 40);
    camera.position.set(0, 0.1, mobile ? 7.4 : 6.4);
    const group = new THREE.Group();
    scene.add(group);

    const clickable: THREE.Mesh[] = [];
    nodes.forEach((node, index) => {
      const material = new THREE.MeshStandardMaterial({
        color: node.color,
        metalness: 0.9,
        roughness: 0.28,
        emissive: node.color,
        emissiveIntensity: node.id === "local" ? 1.25 : 0.25,
      });
      materialsRef.current.set(node.id, material);
      const geometry = index === 2
        ? new THREE.IcosahedronGeometry(0.52, 1)
        : index % 2
          ? new THREE.OctahedronGeometry(0.28, 0)
          : new THREE.DodecahedronGeometry(0.3, 0);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(node.position[0], node.position[1], node.position[2]);
      mesh.userData.id = node.id;
      group.add(mesh);
      clickable.push(mesh);

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(index === 2 ? 0.77 : 0.48, 0.012, 6, 64),
        new THREE.MeshBasicMaterial({ color: node.color, transparent: true, opacity: index === 2 ? 0.44 : 0.2 }),
      );
      halo.position.copy(mesh.position);
      halo.rotation.set(index * 0.47, index * 0.31, index * 0.22);
      group.add(halo);
    });

    const linePoints: number[] = [];
    const center = nodes[2].position;
    nodes.forEach((node, index) => {
      if (index === 2) return;
      linePoints.push(...center, ...node.position);
    });
    linePoints.push(...nodes[0].position, ...nodes[1].position, ...nodes[3].position, ...nodes[4].position);
    const linesGeometry = new THREE.BufferGeometry();
    linesGeometry.setAttribute("position", new THREE.Float32BufferAttribute(linePoints, 3));
    const lines = new THREE.LineSegments(linesGeometry, new THREE.LineBasicMaterial({ color: 0x7895b3, transparent: true, opacity: 0.26 }));
    group.add(lines);

    const orbitMaterial = new THREE.LineBasicMaterial({ color: 0x4d5a6a, transparent: true, opacity: 0.18 });
    [2.15, 2.75].forEach((radius, index) => {
      const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.52, 0, Math.PI * 2, false, 0);
      const points = curve.getPoints(110).map((point) => new THREE.Vector3(point.x, point.y, 0));
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.LineLoop(geometry, orbitMaterial);
      line.rotation.set(index ? 0.7 : 1.15, index ? 0.45 : -0.28, index * 0.4);
      group.add(line);
    });

    const particlesCount = mobile ? 90 : 190;
    const positions = new Float32Array(particlesCount * 3);
    for (let i = 0; i < particlesCount; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 9;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 5;
    }
    const particleGeometry = new THREE.BufferGeometry();
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    scene.add(new THREE.Points(particleGeometry, new THREE.PointsMaterial({ color: 0x8eacc8, size: 0.018, opacity: 0.4, transparent: true })));

    scene.add(new THREE.HemisphereLight(0xc7e8ff, 0x060708, 1.1));
    const light = new THREE.PointLight(0xb6dcff, 26, 12, 2);
    light.position.set(-2, 3, 4);
    scene.add(light);
    const violet = new THREE.PointLight(0x7a64ff, 20, 10, 2);
    violet.position.set(3, -2, 3);
    scene.add(violet);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;
    let velocityX = 0;
    let velocityY = 0;
    let active = true;
    let frame = 0;

    const normalizedPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    };
    const hitTest = (event: PointerEvent) => {
      normalizedPointer(event);
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(clickable, false)[0];
    };
    const pointerDown = (event: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
    };
    const pointerMove = (event: PointerEvent) => {
      const hit = hitTest(event);
      canvas.style.cursor = dragging ? "grabbing" : hit ? "pointer" : "grab";
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      velocityY = dx * 0.006;
      velocityX = dy * 0.004;
      group.rotation.y += velocityY;
      group.rotation.x += velocityX;
      lastX = event.clientX;
      lastY = event.clientY;
    };
    const pointerUp = (event: PointerEvent) => {
      if (!moved) {
        const hit = hitTest(event);
        if (hit?.object.userData.id) onSelectRef.current(hit.object.userData.id);
      }
      dragging = false;
    };
    canvas.addEventListener("pointerdown", pointerDown);
    canvas.addEventListener("pointermove", pointerMove);
    canvas.addEventListener("pointerup", pointerUp);
    canvas.addEventListener("pointercancel", pointerUp);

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
    const observer = new IntersectionObserver(([entry]) => { active = entry.isIntersecting; }, { threshold: 0.01 });
    observer.observe(canvas);
    const clock = new THREE.Clock();
    const render = () => {
      frame = requestAnimationFrame(render);
      if (!active) return;
      const time = clock.getElapsedTime();
      if (!dragging && !reduced) {
        group.rotation.y += 0.0012 + velocityY;
        group.rotation.x += velocityX;
        velocityX *= 0.94;
        velocityY *= 0.94;
      }
      clickable.forEach((mesh, index) => {
        mesh.rotation.x = reduced ? index * 0.2 : time * (0.08 + index * 0.012);
        mesh.rotation.y = reduced ? index * 0.15 : time * (0.11 + index * 0.014);
        mesh.position.y = nodes[index].position[1] + (reduced ? 0 : Math.sin(time * 0.55 + index) * 0.055);
      });
      renderer.render(scene, camera);
    };
    render();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      canvas.removeEventListener("pointerdown", pointerDown);
      canvas.removeEventListener("pointermove", pointerMove);
      canvas.removeEventListener("pointerup", pointerUp);
      canvas.removeEventListener("pointercancel", pointerUp);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material?.dispose?.();
      });
      materialsRef.current.clear();
      renderer.dispose();
    };
  }, []);

  if (failed) return <div className="webgl-fallback"><svg viewBox="0 0 300 220" fill="none" aria-hidden="true"><path d="M150 110 65 45M150 110l85-65M150 110 70 185M150 110l80 75" stroke="#7895b3" /><circle cx="150" cy="110" r="25" stroke="#9d8bff" /><circle cx="65" cy="45" r="13" stroke="#9fdcf4" /><circle cx="235" cy="45" r="13" stroke="#b8bec9" /><circle cx="70" cy="185" r="13" stroke="#b8bec9" /><circle cx="230" cy="185" r="13" stroke="#9fdcf4" /></svg></div>;
  return <canvas ref={canvasRef} aria-label="Interactive 3D ecosystem. Drag to rotate and select any geometric node." />;
}
