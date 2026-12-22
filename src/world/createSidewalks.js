import * as THREE from 'three';
import {
  ROAD_CONFIG,
  QUADRANT_KEYS,
  computeInnerJunctionCorners,
} from './roadConfig.js';

function signedArea2D(poly) {
  let sum = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return 0.5 * sum;
}

function isConvexPolygon2D(poly) {
  const n = poly.length;
  if (n < 3) return false;
  let sign = 0;
  for (let i = 0; i < n; i += 1) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    const p2 = poly[(i + 2) % n];
    const cross = (p1.x - p0.x) * (p2.z - p1.z) - (p1.z - p0.z) * (p2.x - p1.x);
    if (Math.abs(cross) < 1e-6) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return sign !== 0;
}

function ensureCCW2D(poly) {
  return signedArea2D(poly) < 0 ? [...poly].reverse() : poly;
}

function buildExtrudedPolygonGeometry(polyXZ, height) {
  const ccw = ensureCCW2D(polyXZ);
  const shape = new THREE.Shape();
  shape.moveTo(ccw[0].x, -ccw[0].z);
  for (let i = 1; i < ccw.length; i += 1) {
    shape.lineTo(ccw[i].x, -ccw[i].z);
  }
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
  });

  // Extrude along +Z in shape space -> rotate to +Y up so (x, z) matches world XZ
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function createOrientedSegmentMesh(start, end, lengthScale, thickness, height, yCenter, material, geometries) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const baseLength = Math.hypot(dx, dz);
  const length = baseLength * lengthScale;
  if (length < 0.05) return null;

  const geometry = new THREE.BoxGeometry(length, height, thickness);
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set((start.x + end.x) * 0.5, yCenter, (start.z + end.z) * 0.5);
  mesh.rotation.y = -Math.atan2(dz, dx);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function orientDirectionOutward(direction, innerCorner) {
  const dot =
    direction.x * innerCorner.x +
    direction.z * innerCorner.z;

  const sign = dot >= 0 ? 1 : -1;

  return {
    x: direction.x * sign,
    z: direction.z * sign,
  };
}

function buildQuadrantApronPolygon(innerCorner, anchor, basisA, basisB, config) {
  const apronWidth = config.sidewalks.width;
  const minDepth = config.sidewalks.minApronDepth ?? 6;

  // Outward unit directions away from the junction center along each corridor
  const signX = innerCorner.x >= 0 ? 1 : -1;
  const signZ = innerCorner.z >= 0 ? 1 : -1;

  const dirA = orientDirectionOutward(basisA.dir, innerCorner);
  const dirB = orientDirectionOutward(basisB.dir, innerCorner);

  // Use preserved ROAD_CONFIG.junctionCorners anchors as outer frontage constraints
  const projA = Math.max(
    minDepth,
    (anchor.x - innerCorner.x) * dirA.x + (anchor.z - innerCorner.z) * dirA.z
  );
  const projB = Math.max(
    minDepth,
    (anchor.x - innerCorner.x) * dirB.x + (anchor.z - innerCorner.z) * dirB.z
  );

  const depthA = Math.min(Math.max(projA, minDepth), apronWidth * 2.2);
  const depthB = Math.min(Math.max(projB, minDepth), apronWidth * 2.2);

  const p0 = innerCorner;
  const p1 = { x: p0.x + dirA.x * depthA, z: p0.z + dirA.z * depthA };
  const p2 = { x: p0.x + dirA.x * depthA + dirB.x * depthB, z: p0.z + dirA.z * depthA + dirB.z * depthB };
  const p3 = { x: p0.x + dirB.x * depthB, z: p0.z + dirB.z * depthB };

  const quad = [p0, p1, p2, p3];
  if (isConvexPolygon2D(quad)) {
    return quad;
  }

  // Fallback convex apron strictly outside innerCorner if extreme skew ever twists the quad
  return [
    p0,
    { x: p0.x + signX * apronWidth, z: p0.z },
    { x: p0.x + signX * apronWidth, z: p0.z + signZ * apronWidth },
    { x: p0.x, z: p0.z + signZ * apronWidth },
  ];
}

export function createSidewalks(textures, config = ROAD_CONFIG) {
  const group = new THREE.Group();
  group.name = 'BukitBintangSidewalks';

  const geometries = [];
  const materials = [];

  const kerbHeight = config.elevations.kerbTop;
  const kerbThickness = config.sidewalks.kerbThickness;
  const tactileWidth = config.sidewalks.tactileWidth;
  const rampLength = config.sidewalks.rampLength;

  const sidewalkMaterial = new THREE.MeshStandardMaterial({
    map: textures.sidewalkColorMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  materials.push(sidewalkMaterial);

  const kerbMaterial = new THREE.MeshStandardMaterial({
    color: 0x8b9096,
    roughness: 0.82,
    metalness: 0.05,
  });
  materials.push(kerbMaterial);

  const tactileMaterial = new THREE.MeshStandardMaterial({
    map: textures.tactileMap,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  materials.push(tactileMaterial);

  const { corners: innerCorners, basisA, basisB } = computeInnerJunctionCorners(config);

  // Add only the two requested frontage corners; preserve the original road layout.
  for (const key of ['northEast', 'southEast']) {
    const innerCorner = innerCorners[key];
    const frontageAnchor = config.junctionCorners[key];

    const poly = buildQuadrantApronPolygon(innerCorner, frontageAnchor, basisA, basisB, config);
    const slabGeo = buildExtrudedPolygonGeometry(poly, kerbHeight);
    geometries.push(slabGeo);

    const slabMesh = new THREE.Mesh(slabGeo, sidewalkMaterial);
    slabMesh.name = `Sidewalk_${key}`;
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    group.add(slabMesh);

    const [p0, p1, , p3] = poly;

    // Kerbs along the two road-facing inner edges
    const kerbA = createOrientedSegmentMesh(p0, p1, 1, kerbThickness, kerbHeight, kerbHeight * 0.5, kerbMaterial, geometries);
    const kerbB = createOrientedSegmentMesh(p0, p3, 1, kerbThickness, kerbHeight, kerbHeight * 0.5, kerbMaterial, geometries);
    if (kerbA) group.add(kerbA);
    if (kerbB) group.add(kerbB);

    // Corner pedestrian ramp flush with the inner junction vertex
    const rampSpan = Math.min(rampLength, Math.hypot(p1.x - p0.x, p1.z - p0.z) * 0.35);
    const dirEdgeA = {
      x: (p1.x - p0.x) / Math.max(Math.hypot(p1.x - p0.x, p1.z - p0.z), 1e-5),
      z: (p1.z - p0.z) / Math.max(Math.hypot(p1.x - p0.x, p1.z - p0.z), 1e-5),
    };
    const rampEnd = { x: p0.x + dirEdgeA.x * rampSpan, z: p0.z + dirEdgeA.z * rampSpan };
    const rampMesh = createOrientedSegmentMesh(
      p0,
      rampEnd,
      1,
      kerbThickness * 1.15,
      0.04,
      kerbHeight - 0.02,
      kerbMaterial,
      geometries
    );
    if (rampMesh) group.add(rampMesh);

    // Tactile warning strips inset along each road-facing edge
    const inwardA = { x: (p3.x - p0.x) * 0.08, z: (p3.z - p0.z) * 0.08 };
    const tacA = createOrientedSegmentMesh(
      { x: p0.x + inwardA.x, z: p0.z + inwardA.z },
      { x: p1.x + inwardA.x, z: p1.z + inwardA.z },
      0.65,
      tactileWidth,
      0.02,
      config.elevations.tactileStrip,
      tactileMaterial,
      geometries
    );
    if (tacA) group.add(tacA);

    const inwardB = { x: (p1.x - p0.x) * 0.08, z: (p1.z - p0.z) * 0.08 };
    const tacB = createOrientedSegmentMesh(
      { x: p0.x + inwardB.x, z: p0.z + inwardB.z },
      { x: p3.x + inwardB.x, z: p3.z + inwardB.z },
      0.65,
      tactileWidth,
      0.02,
      config.elevations.tactileStrip,
      tactileMaterial,
      geometries
    );
    if (tacB) group.add(tacB);
  }

  return {
    group,
    dispose() {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}