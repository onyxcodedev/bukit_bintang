import * as THREE from 'three';
import {
  ROAD_CONFIG,
  QUADRANT_KEYS,
  getCorridorRotationY,
  getCorridorBasis,
  computeInnerJunctionCorners,
} from './roadConfig.js';

function createSegmentBetweenPoints(start, end, width, y, material, geometries) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const length = Math.hypot(dx, dz);
  if (length < 0.05) return null;

  const geometry = new THREE.PlaneGeometry(length, width);
  geometry.rotateX(-Math.PI / 2);
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set((start.x + end.x) * 0.5, y, (start.z + end.z) * 0.5);
  mesh.rotation.y = -Math.atan2(dz, dx);
  mesh.receiveShadow = true;
  return mesh;
}

function insetPointTowardOrigin(pt, insetMeters) {
  const len = Math.hypot(pt.x, pt.z);
  if (len < 1e-4) return { x: pt.x, z: pt.z };
  const scale = Math.max(0, (len - insetMeters) / len);
  return { x: pt.x * scale, z: pt.z * scale };
}

function createJunctionMedian(corridor, crossCorridor, material, config, geometries) {
  const basis = getCorridorBasis(corridor, config);
  const halfLength = crossCorridor.width * 0.5 + (config.sidewalks.cornerRadius ?? 0) * 1.5;
  const height = config.elevations.kerbTop;
  const geometry = new THREE.BoxGeometry(corridor.medianWidth, height, halfLength * 2);
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'JalanBukitBintangJunctionMedian';
  mesh.position.set(0, height * 0.5, 0);
  mesh.rotation.y = basis.rotY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createCorridorLaneMarkings(corridor, y, lineMaterial, medianMaterial, config, geometries) {
  const group = new THREE.Group();
  const halfLength = corridor.length * 0.5;
  const laneCount = corridor.laneCount;
  const usableWidth = Math.max(corridor.width - corridor.medianWidth, 6);
  const laneWidth = usableWidth / laneCount;

  // Split the centre median at the junction instead of drawing it continuously
  // through the crossing area. The extent accounts for the crossing corridor's
  // width and the angle between the two corridor axes.
  const otherCorridor = corridor === config.corridors.sultanIsmail
    ? config.corridors.bukitBintang
    : config.corridors.sultanIsmail;
  const thisBasis = getCorridorBasis(corridor, config);
  const otherBasis = getCorridorBasis(otherCorridor, config);
  const axisCross = Math.abs(
    thisBasis.dir.x * otherBasis.dir.z - thisBasis.dir.z * otherBasis.dir.x
  );
  const junctionHalfLength =
    (otherCorridor.width * 0.5) / Math.max(axisCross, 0.25) + 1.5;
  const medianSegmentLength = halfLength - junctionHalfLength;

  if (medianSegmentLength > 0.5) {
    for (const side of [-1, 1]) {
      const medianGeo = new THREE.PlaneGeometry(
        corridor.medianWidth,
        medianSegmentLength
      );
      medianGeo.rotateX(-Math.PI / 2);
      geometries.push(medianGeo);

      const medianMesh = new THREE.Mesh(medianGeo, medianMaterial);
      medianMesh.position.set(
        0,
        y,
        side * (junctionHalfLength + medianSegmentLength * 0.5)
      );
      medianMesh.receiveShadow = true;
      group.add(medianMesh);
    }
  }

  // Dashed lane dividers outside the central junction box
  const dashLength = 3.2;
  const gapLength = 4.8;
  const exclusionRadius = Math.max(corridor.width, 26) * 0.82;

  for (let i = 1; i < laneCount; i += 1) {
    const offsetFromCenter = -usableWidth * 0.5 + i * laneWidth;
    if (Math.abs(offsetFromCenter) < corridor.medianWidth * 0.45) continue;

    for (let z = -halfLength + dashLength; z < halfLength - dashLength; z += dashLength + gapLength) {
      if (Math.abs(z) < exclusionRadius) continue;

      const dashGeo = new THREE.PlaneGeometry(config.markings.laneLineWidth, dashLength);
      dashGeo.rotateX(-Math.PI / 2);
      geometries.push(dashGeo);

      const dash = new THREE.Mesh(dashGeo, lineMaterial);
      dash.position.set(offsetFromCenter, y + 0.002, z);
      dash.receiveShadow = true;
      group.add(dash);
    }
  }

  // Stop lines on both approaches just outside the junction box
  const stopOffset = exclusionRadius - 0.5;
  for (const zPos of [-stopOffset, stopOffset]) {
    const stopGeo = new THREE.PlaneGeometry(corridor.width * 0.92, config.markings.stopLineWidth);
    stopGeo.rotateX(-Math.PI / 2);
    geometries.push(stopGeo);

    const stopMesh = new THREE.Mesh(stopGeo, lineMaterial);
    stopMesh.position.set(0, y + 0.003, zPos);
    stopMesh.receiveShadow = true;
    group.add(stopMesh);
  }

  group.rotation.y = getCorridorRotationY(corridor, config);
  return group;
}

export function createRoadMarkings(config = ROAD_CONFIG) {
  const group = new THREE.Group();
  group.name = 'BukitBintangRoadMarkings';

  const geometries = [];
  const materials = [];

  const laneMat = new THREE.MeshStandardMaterial({
    color: config.markings.colorHex,
    roughness: 0.72,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(laneMat);

  const medianMat = new THREE.MeshStandardMaterial({
    color: 0x5c6168,
    roughness: 0.9,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  materials.push(medianMat);

  const scrambleMat = new THREE.MeshStandardMaterial({
    color: config.scramble.colorHex,
    roughness: 0.62,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  materials.push(scrambleMat);

  const laneY = config.elevations.laneMarkings;
  const scrambleY = config.elevations.scrambleCrossing;

  group.add(
    createCorridorLaneMarkings(
      config.corridors.sultanIsmail,
      laneY,
      laneMat,
      medianMat,
      config,
      geometries
    )
  );
  group.add(
    createCorridorLaneMarkings(
      config.corridors.bukitBintang,
      laneY,
      laneMat,
      medianMat,
      config,
      geometries
    )
  );

  // Physical centre kerb through the Jalan Bukit Bintang junction opening.
  // Its length spans the crossing road and the curved corner-return zone.
  group.add(createJunctionMedian(
    config.corridors.bukitBintang,
    config.corridors.sultanIsmail,
    medianMat,
    config,
    geometries
  ));

  // Anchor the yellow X scramble crossing and perimeter bands to mathematically derived inner kerb corners
  const { corners } = computeInnerJunctionCorners(config);
  const inset = config.sidewalks.scrambleCornerInset ?? 0.45;

  const nw = insetPointTowardOrigin(corners.northWest, inset);
  const ne = insetPointTowardOrigin(corners.northEast, inset);
  const se = insetPointTowardOrigin(corners.southEast, inset);
  const sw = insetPointTowardOrigin(corners.southWest, inset);

  const diagWidth = config.scramble.bandWidth;
  const perimWidth = config.scramble.perimeterBandWidth;

  const diagA = createSegmentBetweenPoints(nw, se, diagWidth, scrambleY, scrambleMat, geometries);
  const diagB = createSegmentBetweenPoints(ne, sw, diagWidth, scrambleY, scrambleMat, geometries);
  if (diagA) group.add(diagA);
  if (diagB) group.add(diagB);

  const ordered = [nw, ne, se, sw];
  for (let i = 0; i < QUADRANT_KEYS.length; i += 1) {
    const start = ordered[i];
    const end = ordered[(i + 1) % ordered.length];
    const edgeMesh = createSegmentBetweenPoints(start, end, perimWidth, scrambleY, scrambleMat, geometries);
    if (edgeMesh) group.add(edgeMesh);
  }

  return {
    group,
    dispose() {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}