import * as THREE from 'three';
import { Timer } from 'three/src/core/Timer.js';
import { createScene } from './core/createScene.js';
import { createCamera } from './core/createCamera.js';
import { createRenderer } from './core/createRenderer.js';
import { createLighting } from './core/createLighting.js';
import { createControls } from './core/createControls.js';
import { createRoadEnvironment } from './world/createRoadEnvironment.js';

const canvas = document.querySelector('#webgl');
if (!canvas) {
  throw new Error('Missing #webgl canvas element in index.html');
}

const scene = createScene();
const camera = createCamera(window.innerWidth, window.innerHeight);
const renderer = createRenderer(canvas);
const lighting = createLighting(scene, renderer);
const controls = createControls(camera, renderer.domElement);

// Stage 2B: Bukit Bintang road geometry, sidewalks, markings & yellow X crossing
const roadEnvironment = createRoadEnvironment(renderer);
scene.add(roadEnvironment.group);

// Timer setup (restored working Three.js 0.188.0 core import path)
const timer = new Timer();
timer.connect(document);

function handleResize() {
  const width = window.innerWidth;
  const height = window.innerHeight;

  camera.aspect = height > 0 ? width / height : 1;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
}

window.addEventListener('resize', handleResize);

let animationFrameId = 0;
let disposed = false;

function animate(timestamp) {
  if (disposed) return;
  animationFrameId = window.requestAnimationFrame(animate);

  timer.update(timestamp);
  const delta = Math.min(timer.getDelta(), 0.05);

  // Reserved for Stage 5/7 traffic, monorail & pedestrian animations using delta
  void delta;

  controls.update();
  renderer.render(scene, camera);
}

animationFrameId = window.requestAnimationFrame(animate);

function disposeApp() {
  if (disposed) return;
  disposed = true;

  window.cancelAnimationFrame(animationFrameId);
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('beforeunload', disposeApp);

  if (typeof timer.dispose === 'function') {
    timer.dispose();
  }
  controls.dispose();

  scene.remove(roadEnvironment.group);
  roadEnvironment.dispose();

  lighting.dispose();
  renderer.dispose();
}

window.addEventListener('beforeunload', disposeApp);