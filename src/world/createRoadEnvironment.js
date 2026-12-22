import * as THREE from 'three';
import { ROAD_CONFIG, getCorridorRotationY } from './roadConfig.js';
import { createRoadTextures } from './roadTextures.js';
import { createSidewalks } from './createSidewalks.js';
import { createRoadMarkings } from './createRoadMarkings.js';

function createCorridorAsphalt(corridor, y, material, config, geometries) {
  const geometry = new THREE.PlaneGeometry(corridor.width, corridor.length);
  geometry.rotateX(-Math.PI / 2);
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `Asphalt_${corridor.name.replace(/\s+/g, '')}`;
  mesh.position.y = y;
  mesh.rotation.y = getCorridorRotationY(corridor, config);
  mesh.receiveShadow = true;
  return mesh;
}

export function createRoadEnvironment(renderer, config = ROAD_CONFIG) {
  const group = new THREE.Group();
  group.name = 'BukitBintangRoadEnvironment';

  const geometries = [];
  const materials = [];

  const textures = createRoadTextures(renderer, config);

  const asphaltMaterial = new THREE.MeshStandardMaterial({
    map: textures.asphaltColorMap,
    roughnessMap: textures.asphaltRoughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });
  materials.push(asphaltMaterial);

  // Base ground datum beneath the corridors so oblique gaps never expose void
  const baseGeo = new THREE.PlaneGeometry(420, 420);
  baseGeo.rotateX(-Math.PI / 2);
  geometries.push(baseGeo);

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x3b4047,
    roughness: 0.95,
    metalness: 0.02,
  });
  materials.push(baseMat);

  const baseGround = new THREE.Mesh(baseGeo, baseMat);
  baseGround.position.y = config.elevations.asphalt - 0.05;
  baseGround.receiveShadow = true;
  group.add(baseGround);

  // Shared corridor orientation (nominal 90 deg + configurable yaw)
  group.add(
    createCorridorAsphalt(
      config.corridors.sultanIsmail,
      config.elevations.asphalt,
      asphaltMaterial,
      config,
      geometries
    )
  );
  group.add(
    createCorridorAsphalt(
      config.corridors.bukitBintang,
      config.elevations.asphalt + 0.004,
      asphaltMaterial,
      config,
      geometries
    )
  );

  // Sidewalks, kerbs, tactile strips & markings sharing the same inner junction corners
  const sidewalks = createSidewalks(textures, config);
  const markings = createRoadMarkings(config);

  group.add(sidewalks.group);
  group.add(markings.group);

  return {
    group,
    config,
    dispose() {
      sidewalks.dispose();
      markings.dispose();

      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      textures.dispose();
    },
  };
}