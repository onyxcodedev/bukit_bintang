import * as THREE from 'three';
import { ROAD_CONFIG, getCorridorRotationY, computeInnerJunctionCorners } from './roadConfig.js';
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


function createCentralJunctionSurface(config, material, geometries) {
  const { corners } = computeInnerJunctionCorners(config);
  const ordered = [
    corners.northWest,
    corners.southWest,
    corners.southEast,
    corners.northEast,
  ];

  const shape = new THREE.Shape();
  shape.moveTo(ordered[0].x, -ordered[0].z);
  for (let i = 1; i < ordered.length; i += 1) {
    shape.lineTo(ordered[i].x, -ordered[i].z);
  }
  shape.closePath();

  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const uv = geometry.attributes.uv;
  const position = geometry.attributes.position;
  const uvScale = 18 / Math.max(
    config.corridors.sultanIsmail.length,
    config.corridors.bukitBintang.length
  );
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, position.getX(i) * uvScale, position.getZ(i) * uvScale);
  }
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'CentralJunctionAsphalt';
  mesh.position.y = config.elevations.asphalt + 0.008;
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

  // One continuous asphalt patch hides the overlap seam between the two corridor planes.
  group.add(createCentralJunctionSurface(config, asphaltMaterial, geometries));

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