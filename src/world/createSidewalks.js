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

function createContinuousKerbMesh(points, thickness, height, yCenter, material, geometries) {
  const usable = points.filter((point, index) => (
    index === 0 ||
    Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z) > 0.02
  ));
  if (usable.length < 2) return null;

  // Keep the authored straight/fillet segments as a polyline. The previous
  // TubeGeometry made a rounded bead; a kerb should read as a low, solid wall.
  // Subdivide long segments so the wall remains continuous around the return.
  const sampled = [];
  for (let i = 0; i < usable.length - 1; i += 1) {
    const a = usable[i];
    const b = usable[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(1, Math.ceil(length / 0.35));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      sampled.push({
        x: THREE.MathUtils.lerp(a.x, b.x, t),
        z: THREE.MathUtils.lerp(a.z, b.z, t),
      });
    }
  }
  sampled.push(usable[usable.length - 1]);
  if (sampled.length < 2) return null;

  const halfWidth = Math.max(thickness * 0.5, 0.04);
  const baseY = Math.max(0.002, yCenter - height * 0.5);
  const topY = baseY + height;
  const positions = [];
  const indices = [];

  for (let i = 0; i < sampled.length; i += 1) {
    const previous = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.max(Math.hypot(dx, dz), 1e-5);
    const nx = -dz / length;
    const nz = dx / length;
    const point = sampled[i];

    // Four corners of a rectangular kerb section: left/right at base/top.
    positions.push(
      point.x + nx * halfWidth, baseY, point.z + nz * halfWidth,
      point.x - nx * halfWidth, baseY, point.z - nz * halfWidth,
      point.x + nx * halfWidth, topY, point.z + nz * halfWidth,
      point.x - nx * halfWidth, topY, point.z - nz * halfWidth,
    );
  }

  for (let i = 0; i < sampled.length - 1; i += 1) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Road-facing side, pavement-facing side, and top cap.
    indices.push(
      a, b, b + 2, a, b + 2, a + 2,
      a + 1, a + 3, b + 3, a + 1, b + 3, b + 1,
      a + 2, b + 2, b + 3, a + 2, b + 3, a + 3,
    );
  }

  const first = 0;
  const last = (sampled.length - 1) * 4;
  indices.push(
    first, first + 2, first + 3, first, first + 3, first + 1,
    last, last + 1, last + 3, last, last + 3, last + 2,
  );

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometries.push(geometry);

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'ContinuousSolidKerbReturn';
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

function buildRoundedApronPolygon(innerCorner, anchor, basisA, basisB, config, cornerKey) {
  const base = buildQuadrantApronPolygon(innerCorner, anchor, basisA, basisB, config, cornerKey);
  const [p0, p1, , p3] = base;
  const lengthA = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  const lengthB = Math.hypot(p3.x - p0.x, p3.z - p0.z);

  if (lengthA < 0.05 || lengthB < 0.05) {
    return { polygon: base, curbPath: [p1, p0, p3] };
  }

  const dirA = { x: (p1.x - p0.x) / lengthA, z: (p1.z - p0.z) / lengthA };
  const dirB = { x: (p3.x - p0.x) / lengthB, z: (p3.z - p0.z) / lengthB };
  const dot = THREE.MathUtils.clamp(dirA.x * dirB.x + dirA.z * dirB.z, -1, 1);
  const includedAngle = Math.acos(dot);
  const halfAngle = includedAngle * 0.5;

  if (includedAngle < 0.08 || Math.PI - includedAngle < 0.08) {
    return { polygon: base, curbPath: [p1, p0, p3] };
  }

  // Use a true circular fillet rather than a quadratic approximation. The
  // radius is reduced only when the available apron edges cannot contain it.
  const requestedRadius = config.sidewalks.cornerRadius ?? 5;
  const maxRadius = Math.min(lengthA, lengthB) * 0.42 * Math.tan(halfAngle);
  const radius = Math.min(requestedRadius, maxRadius);
  if (radius < 0.25) return { polygon: base, curbPath: [p1, p0, p3] };

  const tangentDistance = radius / Math.tan(halfAngle);
  const bisectorLength = Math.hypot(dirA.x + dirB.x, dirA.z + dirB.z);
  if (bisectorLength < 1e-5) return { polygon: base, curbPath: [p1, p0, p3] };

  const bisector = {
    x: (dirA.x + dirB.x) / bisectorLength,
    z: (dirA.z + dirB.z) / bisectorLength,
  };
  const centerDistance = radius / Math.sin(halfAngle);
  const center = {
    x: p0.x + bisector.x * centerDistance,
    z: p0.z + bisector.z * centerDistance,
  };
  const arcStart = {
    x: p0.x + dirA.x * tangentDistance,
    z: p0.z + dirA.z * tangentDistance,
  };
  const arcEnd = {
    x: p0.x + dirB.x * tangentDistance,
    z: p0.z + dirB.z * tangentDistance,
  };

  const startAngle = Math.atan2(arcStart.z - center.z, arcStart.x - center.x);
  const endAngle = Math.atan2(arcEnd.z - center.z, arcEnd.x - center.x);
  let sweep = endAngle - startAngle;
  while (sweep > Math.PI) sweep -= Math.PI * 2;
  while (sweep < -Math.PI) sweep += Math.PI * 2;

  const arcSegments = Math.max(8, Math.ceil(Math.abs(sweep) / (Math.PI / 24)));
  const arc = [];
  for (let i = 0; i <= arcSegments; i += 1) {
    const angle = startAngle + sweep * (i / arcSegments);
    arc.push({
      x: center.x + Math.cos(angle) * radius,
      z: center.z + Math.sin(angle) * radius,
    });
  }

  return {
    polygon: [arcStart, p1, base[2], p3, ...arc.slice(1).reverse()],
    curbPath: [p1, arcStart, ...arc.slice(1), p3],
  };
}

// Exact pavement outlines extracted from Bukit Bintang Crossing3.html.
// The source drawing uses X=(pixelX-465)*0.14 and Z=(pixelY-575)*0.14.
// Keep these as authored plan coordinates; do not derive them from apron depths.
function buildReferenceLandmarkCorner(cornerKey) {
  const reference = {
    // WOLO: north-east / screen top-right.
    northEast: {
      polygon: [
        [538, 283], [548, 283], [556, 350], [590, 420],
        [638, 460], [560, 490], [538, 475],
      ],
      curbPath: [
        [538, 283], [548, 283], [556, 350], [590, 420],
        [638, 460], [560, 490], [538, 475], [538, 283],
      ],
    },
    // McDonald's: south-west / screen bottom-left.
    southWest: {
      polygon: [
        [288, 695], [380, 660], [380, 750],
        [370, 750], [330, 715], [290, 705],
      ],
      curbPath: [
        [288, 695], [380, 660], [380, 750],
        [330, 715], [288, 695],
      ],
    },
  }[cornerKey];

  if (!reference) throw new Error(`No reference pavement outline for ${cornerKey}`);

  const toWorld = ([pixelX, pixelY]) => ({
    x: (pixelX - 465) * 0.14,
    z: (pixelY - 575) * 0.14,
  });

  return {
    polygon: reference.polygon.map(toWorld),
    curbPath: reference.curbPath.map(toWorld),
  };
}

function buildQuadrantApronPolygon(innerCorner, anchor, basisA, basisB, config, cornerKey) {
  const apronWidth = config.sidewalks.width;
  const footprint = config.sidewalks.cornerFootprints?.[cornerKey] ?? {};
  // Extend each apron at least one full sidewalk width beyond the inner kerb
  // intersection so its outer edges meet the clipped roadside pavement runs.
  const minDepth = Math.max(
    config.sidewalks.minApronDepth ?? 6,
    config.sidewalks.width
  );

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

  const maxDepth = footprint.maxDepth ?? apronWidth * 2.2;
  const depthA = Math.min(Math.max(footprint.depthA ?? projA, minDepth), maxDepth);
  const depthB = Math.min(Math.max(footprint.depthB ?? projB, minDepth), maxDepth);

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

function createContinuousSidewalkRuns(group, textures, config, basisA, basisB, geometries, materials) {
  const material = new THREE.MeshStandardMaterial({
    map: textures.sidewalkColorMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  materials.push(material);

  const corridors = [
    { corridor: config.corridors.sultanIsmail, basis: basisA, crossCorridor: config.corridors.bukitBintang, crossBasis: basisB },
    { corridor: config.corridors.bukitBintang, basis: basisB, crossCorridor: config.corridors.sultanIsmail, crossBasis: basisA },
  ];

  corridors.forEach(({ corridor, basis, crossCorridor, crossBasis }) => {
    // Stop each pavement run at the far edge of the crossing corridor's
    // sidewalk envelope. The four corner aprons provide the junction returns.
    const crossingProjection = Math.abs(
      crossBasis.normal.x * basis.dir.x + crossBasis.normal.z * basis.dir.z
    );
    const crossingHalfExtent = (
      crossCorridor.width * 0.5 + config.sidewalks.width
    ) / Math.max(crossingProjection, 1e-4);
    const runHalfLength = corridor.length * 0.5;
    const segmentLength = runHalfLength - crossingHalfExtent;
    if (segmentLength < 0.5) return;

    const lateralOffset = corridor.width * 0.5 + config.sidewalks.width * 0.5;
    const y = config.elevations.kerbTop - 0.006;

    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const geometry = new THREE.PlaneGeometry(config.sidewalks.width, segmentLength);
        geometry.rotateX(-Math.PI / 2);
        geometries.push(geometry);

        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `ContinuousSidewalk_${corridor.name.replace(/\s+/g, '')}_${side < 0 ? 'Left' : 'Right'}_${end < 0 ? 'Near' : 'Far'}`;
        const centerAlong = end * (crossingHalfExtent + segmentLength * 0.5);
        mesh.position.set(
          basis.dir.x * centerAlong + basis.normal.x * side * lateralOffset,
          y,
          basis.dir.z * centerAlong + basis.normal.z * side * lateralOffset
        );
        mesh.rotation.y = basis.rotY;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  });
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

  // Continuous pavement runs connect the corner returns along each road edge.
  // Corner aprons sit slightly higher and cover the overlapping run ends.
  createContinuousSidewalkRuns(group, textures, config, basisA, basisB, geometries, materials);

  for (const key of QUADRANT_KEYS) {
    const innerCorner = innerCorners[key];
    const frontageAnchor = config.junctionCorners[key];

    const isLandmarkCorner = key === 'northEast' || key === 'southWest';
    const { polygon: poly, curbPath } = isLandmarkCorner
      ? buildReferenceLandmarkCorner(key)
      : buildRoundedApronPolygon(innerCorner, frontageAnchor, basisA, basisB, config, key);
    const slabGeo = buildExtrudedPolygonGeometry(poly, kerbHeight);
    geometries.push(slabGeo);

    const slabMesh = new THREE.Mesh(slabGeo, sidewalkMaterial);
    slabMesh.name = `Sidewalk_${key}`;
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    group.add(slabMesh);

    // The two HTML-authored landmark outlines already contain their exact
    // kerb returns. Do not reinterpret their vertices as the generic apron
    // corner order (that was the source of misplaced ramps and tactile strips).
    if (!isLandmarkCorner) {
      const [arcStart, p1, , p3] = poly;
  
      // One continuous swept kerb follows both straight approaches and the
      // circular corner return. This avoids the visible joints between boxes.
      const kerb = createContinuousKerbMesh(
        curbPath, kerbThickness, kerbHeight, kerbHeight * 0.5,
        kerbMaterial, geometries
      );
      if (kerb) group.add(kerb);
  
      // Dropped kerb at the first crossing approach.
      const edgeLength = Math.hypot(p1.x - arcStart.x, p1.z - arcStart.z);
      const rampSpan = Math.min(rampLength, edgeLength * 0.7);
      const rampEnd = {
        x: arcStart.x + (p1.x - arcStart.x) / Math.max(edgeLength, 1e-5) * rampSpan,
        z: arcStart.z + (p1.z - arcStart.z) / Math.max(edgeLength, 1e-5) * rampSpan,
      };
      const rampMesh = createOrientedSegmentMesh(
        arcStart, rampEnd, 1, kerbThickness * 1.15, 0.04,
        kerbHeight - 0.02, kerbMaterial, geometries
      );
      if (rampMesh) group.add(rampMesh);
  
      // Tactile strips track both straight crossing approaches.
      const arcEnd = curbPath[curbPath.length - 2];
      const inwardA = { x: (p3.x - arcStart.x) * 0.08, z: (p3.z - arcStart.z) * 0.08 };
      const tacA = createOrientedSegmentMesh(
        { x: arcStart.x + inwardA.x, z: arcStart.z + inwardA.z },
        { x: p1.x + inwardA.x, z: p1.z + inwardA.z },
        0.65, tactileWidth, 0.02, config.elevations.tactileStrip,
        tactileMaterial, geometries
      );
      if (tacA) group.add(tacA);
  
      const inwardB = { x: (p1.x - arcEnd.x) * 0.08, z: (p1.z - arcEnd.z) * 0.08 };
      const tacB = createOrientedSegmentMesh(
        { x: arcEnd.x + inwardB.x, z: arcEnd.z + inwardB.z },
        { x: p3.x + inwardB.x, z: p3.z + inwardB.z },
        0.65, tactileWidth, 0.02, config.elevations.tactileStrip,
        tactileMaterial, geometries
      );
      if (tacB) group.add(tacB);
    }
  }

  return {
    group,
    dispose() {
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}