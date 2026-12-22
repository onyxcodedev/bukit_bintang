import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export function createControls(camera, domElement) {
  const controls = new OrbitControls(camera, domElement);

  controls.enableDamping = true;
  controls.dampingFactor = 0.06;

  // Prevent the camera from moving beneath the ground
  controls.maxPolarAngle = Math.PI * 0.49;

  controls.minDistance = 4;
  controls.maxDistance = 260;

  controls.target.set(0, 1.5, 0);
  controls.update();

  return controls;
}