import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { StudioMood } from '@/components/studio-stage';

export function createStudio(
  element: HTMLElement,
  mood: () => {
    mood: StudioMood;
    urgent: boolean;
    motion: boolean;
    celebrate?: boolean;
  },
) {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.setClearColor(0x040815, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  element.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x050919, 0.035);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 90);
  camera.position.set(0, 4.6, 14);
  camera.lookAt(0, 1.2, 0);
  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.65, 0.55, 1.1);
  const output = new OutputPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(bloom);
  composer.addPass(output);
  scene.add(new THREE.HemisphereLight(0x7caaff, 0x071020, 2.4));
  const key = new THREE.DirectionalLight(0xc9ddff, 5);
  key.position.set(-4, 8, 5);
  scene.add(key);
  const gold = new THREE.PointLight(0xffc967, 50, 25);
  gold.position.set(4, 3, 2);
  scene.add(gold);
  const metal = new THREE.MeshStandardMaterial({
    color: 0x101d38,
    metalness: 0.8,
    roughness: 0.27,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x081229,
    metalness: 0.7,
    roughness: 0.3,
  });
  const blue = new THREE.MeshBasicMaterial({ color: 0x3b78ee });
  const glow = new THREE.MeshBasicMaterial({ color: 0xf6c568 });
  blue.color.multiplyScalar(2.3);
  glow.color.multiplyScalar(2.5);
  function mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    scene.add(object);
    return object;
  }
  const floor = mesh(new THREE.PlaneGeometry(100, 100), dark, 0, -2.05, 0);
  floor.rotation.x = -Math.PI / 2;
  mesh(new THREE.CylinderGeometry(7.4, 7.8, 0.35, 96), metal, 0, -1.86, 0);
  mesh(new THREE.CylinderGeometry(5.5, 5.8, 0.25, 96), dark, 0, -1.56, 0);
  const rings: THREE.Mesh[] = [];
  [5.5, 6.15, 7.45, 9.7, 12].forEach((radius, i) => {
    const ring = mesh(
      new THREE.TorusGeometry(radius, i < 3 ? 0.035 : 0.02, 8, 128),
      i % 2 ? blue : glow,
      0,
      i < 3 ? -1.4 - i * 0.13 : -1.99,
      0,
    );
    ring.rotation.x = Math.PI / 2;
    rings.push(ring);
  });
  // Faceted studio walls and their narrow LED edges create real perspective.
  for (let i = 0; i < 17; i++) {
    const a = Math.PI * (0.08 + (i / 16) * 0.84);
    const x = Math.cos(a) * 10.4,
      z = -Math.sin(a) * 7.1;
    const height = 6.7 + Math.sin(a) * 1.2;
    const p = mesh(
      new THREE.BoxGeometry(0.8, height, 0.6),
      metal,
      x,
      height / 2 - 2,
      z,
    );
    p.rotation.y = -a;
    const light = mesh(
      new THREE.BoxGeometry(0.055, height - 0.25, 0.075),
      i % 3 === 0 ? glow : blue,
      x + 0.25,
      height / 2 - 2,
      z + 0.37,
    );
    light.rotation.y = -a;
  }
  // A pair of suspended lighting trusses frames the question board.
  [8.8, 10.8].forEach((r, i) => {
    const arch = mesh(
      new THREE.TorusGeometry(r, 0.055, 8, 100, Math.PI),
      i ? blue : glow,
      0,
      -1.6,
      -5.3 - i,
    );
    arch.scale.y = 0.88;
  });
  const beams: THREE.Group[] = [];
  [-1, 1].forEach((side) => {
    for (let j = 0; j < 2; j++) {
      const pivot = new THREE.Group();
      pivot.position.set(side * (6.7 + j * 1.8), 7, -3);
      scene.add(pivot);
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 12, 32, 1, true),
        new THREE.MeshBasicMaterial({
          color: j ? 0x5794ff : 0xffce7c,
          transparent: true,
          opacity: 0.075,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      beam.position.y = -6;
      pivot.add(beam);
      beams.push(pivot);
      mesh(
        new THREE.CylinderGeometry(0.18, 0.26, 0.38, 16),
        glow,
        pivot.position.x,
        7,
        -3,
      );
    }
  });
  const particles = new THREE.BufferGeometry();
  const positions = new Float32Array(90 * 3);
  for (let i = 0; i < 90; i++) {
    positions[i * 3] = Math.sin(i * 53.7) * 13;
    positions[i * 3 + 1] = (i % 19) * 0.5 - 1;
    positions[i * 3 + 2] = Math.cos(i * 17.3) * 7 - 3;
  }
  particles.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dust = new THREE.Points(
    particles,
    new THREE.PointsMaterial({
      color: 0xffd48c,
      size: 0.035,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  scene.add(dust);
  // Drifting, layered stage haze: procedural noise instead of image downloads.
  const smoke = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x6f9fd4) },
      uEnergy: { value: 0.5 },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uEnergy;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
      }
      float fbm(vec2 p) { return noise(p) * .57 + noise(p * 2.03) * .28 + noise(p * 4.01) * .15; }
      void main() {
        vec2 p = vUv * vec2(7.0, 3.5);
        p.x += uTime * .15;
        p.y += fbm(p + uTime * .12) * 1.8;
        float cloud = fbm(p + vec2(fbm(p - uTime * .1), -uTime * .09));
        float edges = smoothstep(0., .14, vUv.x) * smoothstep(0., .14, 1. - vUv.x);
        float height = smoothstep(0., .18, vUv.y) * (1. - smoothstep(.3, 1., vUv.y));
        float alpha = smoothstep(.26, .72, cloud) * edges * height * uEnergy;
        gl_FragColor = vec4(uColor * (cloud + .4), alpha);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  [-1.2, -0.6, 0.1].forEach((y, i) => {
    const haze = mesh(new THREE.PlaneGeometry(31, 7), smoke, 0, y, 2 - i * 2);
    haze.rotation.x = -0.18;
    haze.rotation.z = i % 2 ? 0.07 : -0.06;
  });
  // Bright floor jets make the finale feel like an actual studio celebration.
  const jets: THREE.Mesh[] = [];
  [-7, -5.5, 5.5, 7].forEach((x) => {
    const jet = mesh(
      new THREE.ConeGeometry(0.32, 5, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffe0a0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      x,
      0.8,
      0,
    );
    jet.rotation.z = Math.PI;
    jets.push(jet);
  });
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.085, 0.17),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    180,
  );
  const confettiColors = [0xffd17d, 0x65aaff, 0xffeac2, 0x50e0c3];
  for (let i = 0; i < 180; i++)
    confetti.setColorAt(
      i,
      new THREE.Color(confettiColors[i % 4]).multiplyScalar(1.5),
    );
  confetti.frustumCulled = false;
  confetti.visible = false;
  scene.add(confetti);
  const dummy = new THREE.Object3D();
  const targetColor = new THREE.Color();
  const smokeGold = new THREE.Color(0xbf985f);
  const smokeBlue = new THREE.Color(0x5385b0);
  let lastFrame = 0;
  let lastMood = '';
  let lost = false;
  let finaleStart = 0;
  let previousPhase = '';
  let renderCost = 0;
  let measuredFrames = 0;
  const draw = (time: number) => {
    if (document.hidden || lost || time - lastFrame < 32) return;
    const current = mood();
    const stamp = `${current.mood}-${current.urgent}-${current.motion}-${current.celebrate !== false}`;
    const reduced = !current.motion;
    if (reduced && stamp === lastMood) return;
    lastFrame = time;
    lastMood = stamp;
    if (current.mood !== previousPhase) {
      if (current.mood === 'finished') finaleStart = time;
      previousPhase = current.mood;
    }
    targetColor.set(
      current.urgent
        ? 0xff705c
        : current.mood === 'reveal'
          ? 0x4ff1bc
          : 0xffce73,
    );
    targetColor.multiplyScalar(current.mood === 'finished' ? 3 : 2.1);
    glow.color.lerp(targetColor, reduced ? 1 : 0.075);
    const t = reduced ? 0 : time * 0.0005;
    beams.forEach((beam, i) => {
      beam.rotation.z = Math.sin(t + i * 1.6) * 0.5 + (i < 2 ? -0.3 : 0.3);
      beam.rotation.x = Math.cos(t * 0.6 + i) * 0.25;
    });
    dust.rotation.y = t * 0.045;
    smoke.uniforms.uTime.value = t * 2;
    smoke.uniforms.uEnergy.value = current.mood === 'finished' ? 0.4 : 0.2;
    smoke.uniforms.uColor.value.lerp(
      current.mood === 'finished' ? smokeGold : smokeBlue,
      0.03,
    );
    const finaleTime = (time - finaleStart) / 1000;
    confetti.visible =
      current.mood === 'finished' &&
      current.celebrate !== false &&
      !reduced &&
      finaleTime < 16;
    jets.forEach((jet, i) => {
      (jet.material as THREE.MeshBasicMaterial).opacity =
        current.mood === 'finished' && !reduced && finaleTime < 4
          ? 0.25 + Math.sin(t * 6 + i) * 0.08
          : 0;
    });
    if (confetti.visible) {
      for (let i = 0; i < 180; i++) {
        const age = finaleTime - (i % 13) * 0.09;
        const side = i % 2 ? 1 : -1;
        dummy.position.set(
          side * (6 - age * (0.4 + (i % 9) * 0.12)) + Math.sin(age + i) * 0.6,
          -1 + age * (4 + (i % 7) * 0.25) - age * age * 0.55,
          1 + Math.sin(i * 23) * 5,
        );
        dummy.rotation.set(age * 2 + i, age * 3 + i * 0.5, age + i);
        dummy.scale.setScalar(age < 0 ? 0 : 1);
        dummy.updateMatrix();
        confetti.setMatrixAt(i, dummy.matrix);
      }
      confetti.instanceMatrix.needsUpdate = true;
    }
    const began = performance.now();
    composer.render();
    // Reduce the scenery's resolution on modest TV hardware, keeping UI sharp.
    if (++measuredFrames <= 90) renderCost += performance.now() - began;
    if (measuredFrames === 90 && renderCost / 90 > 14) {
      renderer.setPixelRatio(0.85);
      composer.setPixelRatio(0.85);
    }
  };
  const resize = () => {
    camera.aspect = element.clientWidth / Math.max(element.clientHeight, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(element.clientWidth, element.clientHeight);
    composer.setSize(element.clientWidth, element.clientHeight);
    lastMood = '';
    draw(performance.now());
  };
  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    renderer.domElement.style.opacity = '0';
  };
  const onRestored = () => {
    lost = false;
    lastMood = '';
    renderer.domElement.style.opacity = '1';
  };
  renderer.domElement.addEventListener('webglcontextlost', onLost);
  renderer.domElement.addEventListener('webglcontextrestored', onRestored);
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  resize();
  renderer.setAnimationLoop(draw);
  return () => {
    observer.disconnect();
    renderer.setAnimationLoop(null);
    renderer.domElement.removeEventListener('webglcontextlost', onLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
    const materials = new Set<THREE.Material>();
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
        object.geometry.dispose();
        (Array.isArray(object.material)
          ? object.material
          : [object.material]
        ).forEach((m) => materials.add(m));
      }
    });
    materials.forEach((material) => material.dispose());
    confetti.dispose();
    bloom.dispose();
    output.dispose();
    composer.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
}
