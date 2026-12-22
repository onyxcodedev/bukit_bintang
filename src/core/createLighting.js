import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export function createLighting(scene, renderer) {
  // Generate an environment map for physically based reflections
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnvironment = new RoomEnvironment();
  const envRenderTarget = pmremGenerator.fromScene(roomEnvironment, 0.04);

  scene.environment = envRenderTarget.texture;
  scene.environmentIntensity = 0.45;

  // Ambient sky and ground illumination
  const hemiLight = new THREE.HemisphereLight(
    0xdbeeff,
    0x4b4a45,
    0.7
  );

  hemiLight.position.set(0, 120, 0);
  scene.add(hemiLight);

  // Main tropical daylight
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.8);

  sunLight.position.set(65, 95, 50);
  sunLight.castShadow = true;

  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 280;

  const frustum = 75;

  sunLight.shadow.camera.left = -frustum;
  sunLight.shadow.camera.right = frustum;
  sunLight.shadow.camera.top = frustum;
  sunLight.shadow.camera.bottom = -frustum;

  sunLight.shadow.camera.updateProjectionMatrix();

  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;

  scene.add(sunLight);
  scene.add(sunLight.target);

  function dispose() {
    if (scene.environment === envRenderTarget.texture) {
      scene.environment = null;
    }

    scene.environmentIntensity = 1;

    envRenderTarget.dispose();
    roomEnvironment.dispose();
    pmremGenerator.dispose();

    scene.remove(hemiLight);
    scene.remove(sunLight.target);
    scene.remove(sunLight);

    sunLight.shadow.dispose();
  }

  return {
    sunLight,
    hemiLight,
    dispose,
  };
}