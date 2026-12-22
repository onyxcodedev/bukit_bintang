import * as THREE from 'three';
import { ROAD_CONFIG, getCorridorRotationY, getCorridorBasis, computeInnerJunctionCorners } from './roadConfig.js';
import { createRoadTextures } from './roadTextures.js';
import { createSidewalks } from './createSidewalks.js';
import { createRoadMarkings } from './createRoadMarkings.js';

function createCorridorAsphalt(corridor, y, material, config, geometries) {
  const geometry = new THREE.PlaneGeometry(corridor.width, corridor.length);
  geometry.rotateX(-Math.PI / 2);
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `Asphalt_${corridor.name.replace(/\\s+/g, '')}`;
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
  applyAsphaltUVs(geometry, config);
  geometry.computeVertexNormals();
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'CentralJunctionAsphalt';
  mesh.position.y = config.elevations.asphalt + 0.008;
  mesh.receiveShadow = true;
  return mesh;
}

function applyAsphaltUVs(geometry, config) {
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
}

// For the current near-orthogonal junction, build the union of both road
// corridors as one cross-shaped surface. The four re-entrant corners use
// quadratic fillets, so there are no overlapping rectangular asphalt planes
// or a separate square patch at the centre.
function createUnifiedOrthogonalRoadSurface(config, material, geometries) {
  const corridorA = config.corridors.sultanIsmail;
  const corridorB = config.corridors.bukitBintang;
  const basisA = getCorridorBasis(corridorA, config);
  const basisB = getCorridorBasis(corridorB, config);
  const alignment = Math.abs(
    basisA.dir.x * basisB.dir.x + basisA.dir.z * basisB.dir.z
  );

  // Keep the existing general-angle construction for deliberately skewed
  // configurations; this cross-footprint assumes perpendicular corridors.
  if (alignment > 0.015) return null;

  const halfA = corridorA.width * 0.5;
  const halfB = corridorB.width * 0.5;
  const halfLengthA = corridorA.length * 0.5;
  const halfLengthB = corridorB.length * 0.5;
  const radius = Math.min(
    config.sidewalks.cornerRadius ?? 5,
    halfA * 0.42,
    halfB * 0.42
  );

  const shape = new THREE.Shape();
  const move = (u, v) => {
    const x = basisA.dir.x * u + basisB.dir.x * v;
    const z = basisA.dir.z * u + basisB.dir.z * v;
    shape.moveTo(x, -z);
  };
  const line = (u, v) => {
    const x = basisA.dir.x * u + basisB.dir.x * v;
    const z = basisA.dir.z * u + basisB.dir.z * v;
    shape.lineTo(x, -z);
  };
  const quad = (cu, cv, u, v) => {
    const cx = basisA.dir.x * cu + basisB.dir.x * cv;
    const cz = basisA.dir.z * cu + basisB.dir.z * cv;
    const x = basisA.dir.x * u + basisB.dir.x * v;
    const z = basisA.dir.z * u + basisB.dir.z * v;
    shape.quadraticCurveTo(cx, -cz, x, -z);
  };

  move(-halfLengthA, -halfA);
  line(-halfB - radius, -halfA);
  quad(-halfB, -halfA, -halfB, -halfA - radius);
  line(-halfB, -halfLengthB);
  line(halfB, -halfLengthB);
  line(halfB, -halfA - radius);
  quad(halfB, -halfA, halfB + radius, -halfA);
  line(halfLengthA, -halfA);
  line(halfLengthA, halfA);
  line(halfB + radius, halfA);
  quad(halfB, halfA, halfB, halfA + radius);
  line(halfB, halfLengthB);
  line(-halfB, halfLengthB);
  line(-halfB, halfA + radius);
  quad(-halfB, halfA, -halfB - radius, halfA);
  line(-halfLengthA, halfA);
  shape.closePath();

  const geometry = new THREE.ShapeGeometry(shape, 8);
  geometry.rotateX(-Math.PI / 2);
  applyAsphaltUVs(geometry, config);
  geometry.computeVertexNormals();
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'UnifiedCrossJunctionAsphalt';
  mesh.position.y = config.elevations.asphalt + 0.004;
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

  const unifiedRoad = createUnifiedOrthogonalRoadSurface(config, asphaltMaterial, geometries);
  if (unifiedRoad) {
    group.add(unifiedRoad);
  } else {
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
    group.add(createCentralJunctionSurface(config, asphaltMaterial, geometries));
  }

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
