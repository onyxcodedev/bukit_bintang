import * as THREE from 'three';

export function createScene() {
  const scene = new THREE.Scene();

  // Tropical daytime sky and atmospheric depth
  scene.background = new THREE.Color(0x9ec5e8);
  scene.fog = new THREE.FogExp2(0xb8d2e6, 0.00065);

  return scene;
}