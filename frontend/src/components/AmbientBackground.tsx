import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import './ambient-background.css';

/**
 * DESIGN.md 3D direction: a slowly rotating translucent wireframe "vault
 * sphere" with a lime core and a faint node field. Fixed, ambient, very low
 * contrast. Pauses on prefers-reduced-motion and hidden tabs. Never
 * interactive.
 */
export function AmbientBackground({ intensity = 1 }: { intensity?: number }) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Graceful degradation: no WebGL (jsdom, GPU-blocked browsers) → no 3D layer.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 14);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);

    // Wireframe vault sphere: outer shell + inner lime core.
    const group = new THREE.Group();
    const lime = new THREE.Color('#7EDB3A');
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 20, 14),
      new THREE.MeshBasicMaterial({
        color: 0x2a2a2a,
        wireframe: true,
        transparent: true,
        opacity: 0.14 * intensity,
      }),
    );
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.9, 1),
      new THREE.MeshBasicMaterial({
        color: lime,
        wireframe: true,
        transparent: true,
        opacity: 0.1 * intensity,
      }),
    );
    group.add(shell, core);
    scene.add(group);

    // Drifting node field — faint lime points, the "linked chain" idea.
    const NODE_COUNT = 90;
    const positions = new Float32Array(NODE_COUNT * 3);
    for (let i = 0; i < NODE_COUNT; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 30;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 4;
    }
    const nodes = new THREE.Points(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(positions, 3),
      ),
      new THREE.PointsMaterial({
        color: lime,
        size: 0.07,
        transparent: true,
        opacity: 0.16 * intensity,
      }),
    );
    scene.add(nodes);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = mount;
      // updateStyle (default) keeps the canvas CSS-sized to its mount.
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0;
    const tick = () => {
      group.rotation.y += 0.0016;
      group.rotation.x = Math.sin(Date.now() * 0.00012) * 0.08;
      nodes.rotation.y -= 0.0006;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!reduced && !document.hidden) raf = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', onVisibility);

    if (reduced) renderer.render(scene, camera); // static single frame
    else raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      ro.disconnect();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, [intensity]);

  return <div ref={mountRef} className="ambient-3d" aria-hidden="true" />;
}

export default AmbientBackground;
