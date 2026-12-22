import * as THREE from 'three';
import { ROAD_CONFIG } from './roadConfig.js';

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function configureTexture(canvas, { repeatX = 1, repeatY = 1, colorSpace = THREE.NoColorSpace, maxAnisotropy = 8 }) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = colorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

export function createRoadTextures(renderer, config = ROAD_CONFIG) {
  const maxAnisotropy = Math.min(
    config.textures.maxAnisotropy,
    renderer?.capabilities?.getMaxAnisotropy?.() ?? 4
  );

  // 1. Weathered tropical asphalt albedo + roughness map
  const asphaltSize = config.textures.asphaltSize;
  const asphaltCanvas = document.createElement('canvas');
  asphaltCanvas.width = asphaltSize;
  asphaltCanvas.height = asphaltSize;
  const asphaltCtx = asphaltCanvas.getContext('2d');

  const randAsphalt = createSeededRandom(20261222);
  asphaltCtx.fillStyle = '#2d3138';
  asphaltCtx.fillRect(0, 0, asphaltSize, asphaltSize);

  for (let i = 0; i < 18000; i += 1) {
    const x = randAsphalt() * asphaltSize;
    const y = randAsphalt() * asphaltSize;
    const r = 0.6 + randAsphalt() * 2.1;
    const shade = 34 + Math.floor(randAsphalt() * 34);
    asphaltCtx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.28)`;
    asphaltCtx.fillRect(x, y, r, r);
  }

  // Subtle darker tire-wear bands along lanes
  const wearGrad = asphaltCtx.createLinearGradient(0, 0, asphaltSize, 0);
  wearGrad.addColorStop(0.0, 'rgba(15, 17, 20, 0.22)');
  wearGrad.addColorStop(0.5, 'rgba(15, 17, 20, 0.04)');
  wearGrad.addColorStop(1.0, 'rgba(15, 17, 20, 0.22)');
  asphaltCtx.fillStyle = wearGrad;
  asphaltCtx.fillRect(0, 0, asphaltSize, asphaltSize);

  const asphaltColorMap = configureTexture(asphaltCanvas, {
    repeatX: 18,
    repeatY: 18,
    colorSpace: THREE.SRGBColorSpace,
    maxAnisotropy,
  });

  // Roughness variation map (higher values = rougher aggregate)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = asphaltSize;
  roughCanvas.height = asphaltSize;
  const roughCtx = roughCanvas.getContext('2d');
  const randRough = createSeededRandom(55109);
  roughCtx.fillStyle = 'rgb(205, 205, 205)';
  roughCtx.fillRect(0, 0, asphaltSize, asphaltSize);

  for (let i = 0; i < 12000; i += 1) {
    const x = randRough() * asphaltSize;
    const y = randRough() * asphaltSize;
    const size = 1 + randRough() * 3;
    const v = 165 + Math.floor(randRough() * 78);
    roughCtx.fillStyle = `rgba(${v}, ${v}, ${v}, 0.35)`;
    roughCtx.fillRect(x, y, size, size);
  }

  const asphaltRoughnessMap = configureTexture(roughCanvas, {
    repeatX: 18,
    repeatY: 18,
    colorSpace: THREE.NoColorSpace,
    maxAnisotropy,
  });

  // 2. Concrete sidewalk paving slabs with expansion joints
  const sidewalkSize = config.textures.sidewalkSize;
  const sidewalkCanvas = document.createElement('canvas');
  sidewalkCanvas.width = sidewalkSize;
  sidewalkCanvas.height = sidewalkSize;
  const sidewalkCtx = sidewalkCanvas.getContext('2d');
  const randSlab = createSeededRandom(90817);

  sidewalkCtx.fillStyle = '#9ea3a8';
  sidewalkCtx.fillRect(0, 0, sidewalkSize, sidewalkSize);

  const tiles = 8;
  const step = sidewalkSize / tiles;
  for (let gx = 0; gx < tiles; gx += 1) {
    for (let gy = 0; gy < tiles; gy += 1) {
      const delta = Math.floor((randSlab() - 0.5) * 18);
      const base = 158 + delta;
      sidewalkCtx.fillStyle = `rgb(${base}, ${base + 2}, ${base + 4})`;
      sidewalkCtx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }

  sidewalkCtx.strokeStyle = 'rgba(65, 68, 72, 0.65)';
  sidewalkCtx.lineWidth = 2;
  for (let i = 0; i <= tiles; i += 1) {
    const p = i * step;
    sidewalkCtx.beginPath();
    sidewalkCtx.moveTo(p, 0);
    sidewalkCtx.lineTo(p, sidewalkSize);
    sidewalkCtx.stroke();

    sidewalkCtx.beginPath();
    sidewalkCtx.moveTo(0, p);
    sidewalkCtx.lineTo(sidewalkSize, p);
    sidewalkCtx.stroke();
  }

  const sidewalkColorMap = configureTexture(sidewalkCanvas, {
    repeatX: 4,
    repeatY: 4,
    colorSpace: THREE.SRGBColorSpace,
    maxAnisotropy,
  });

  // 3. Tactile yellow warning paving texture for pedestrian crossings
  const tactileCanvas = document.createElement('canvas');
  tactileCanvas.width = 256;
  tactileCanvas.height = 256;
  const tactileCtx = tactileCanvas.getContext('2d');
  tactileCtx.fillStyle = '#d4a617';
  tactileCtx.fillRect(0, 0, 256, 256);

  tactileCtx.fillStyle = '#f0c832';
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      tactileCtx.beginPath();
      tactileCtx.arc(x, y, 7, 0, Math.PI * 2);
      tactileCtx.fill();
    }
  }

  const tactileMap = configureTexture(tactileCanvas, {
    repeatX: 6,
    repeatY: 1,
    colorSpace: THREE.SRGBColorSpace,
    maxAnisotropy,
  });

  const textures = [asphaltColorMap, asphaltRoughnessMap, sidewalkColorMap, tactileMap];

  return {
    asphaltColorMap,
    asphaltRoughnessMap,
    sidewalkColorMap,
    tactileMap,
    dispose() {
      for (const tex of textures) {
        tex.dispose();
      }
    },
  };
}