import * as THREE from 'three';

export function createCamera(width, height) {
  const aspect = height > 0 ? width / height : 1;

  const camera = new THREE.PerspectiveCamera(
    55,
    aspect,
    0.2,
    2500
  );

  // Elevated street-corner inspection position
  camera.position.set(28, 16, 36);

  return camera;
}