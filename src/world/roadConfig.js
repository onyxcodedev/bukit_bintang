export const TRAFFIC_PRESETS = {
  current_post_jul2024: {
    id: 'current_post_jul2024',
    label: 'Post-July 2024 Reverted Baseline (LHT)',
    // Provisional flow flags for Stage 5/7 routing; verify against DBKL signage/GIS
    sultanIsmailTwoWayStretch: false,
    scrambleAllPedestrianPhase: true,
    corridors: {
      sultanIsmail: {
        // Primary monorail corridor; default flow is one-way along the Raja Chulan–Bukit Bintang stretch
        directions: ['westbound_to_bukit_bintang'],
      },
      bukitBintang: {
        directions: ['northbound', 'southbound'],
      },
    },
  },
  trial_may_jul2024: {
    id: 'trial_may_jul2024',
    label: 'May–July 2024 Two-Way Trial (Historical)',
    sultanIsmailTwoWayStretch: true,
    scrambleAllPedestrianPhase: true,
    corridors: {
      sultanIsmail: {
        directions: ['westbound_to_bukit_bintang', 'eastbound_trial'],
      },
      bukitBintang: {
        directions: ['northbound', 'southbound'],
      },
    },
  },
};

export const DEFAULT_TRAFFIC_PRESET = 'current_post_jul2024';

export const QUADRANT_KEYS = ['northWest', 'northEast', 'southEast', 'southWest'];

export const ROAD_CONFIG = {
  // Provisional reference frame: origin (0, 0, 0) is the scramble crossing center (Y up, 1 unit = 1m).
  // Nominal intersection angle is 90 deg; corridor yaw values start at 0 rad for calibration.
  accuracyNote: 'Provisional dimensions — calibrate against aerial/survey references.',
  trafficPreset: DEFAULT_TRAFFIC_PRESET,
  nominalIntersectionAngle: Math.PI / 2,

  // Layered heights (meters) to avoid Z-fighting
  elevations: {
    asphalt: 0.0,
    laneMarkings: 0.014,
    scrambleCrossing: 0.024,
    kerbTop: 0.16,
    tactileStrip: 0.172,
    monorailDeckReferenceY: 11.5, // Placeholder datum for Stage 4 alignment over Jalan Sultan Ismail
  },

  // Configurable corridor geometry (baseYaw = nominal axis, yaw = provisional skew deviation)
  corridors: {
    sultanIsmail: {
      name: 'Jalan Sultan Ismail',
      hasMonorailAlignment: true,
      baseYaw: Math.PI / 2, // Nominal East-West-ish cross-axis
      yaw: 0, // Configurable skew deviation (radians); initially 0
      length: 280,
      width: 24,
      laneCount: 6,
      medianWidth: 1.2,
    },
    bukitBintang: {
      name: 'Jalan Bukit Bintang',
      hasMonorailAlignment: false,
      baseYaw: 0, // Nominal North-South-ish axis along Z
      yaw: 0, // Configurable skew deviation (radians); initially 0
      length: 280,
      width: 26,
      laneCount: 6,
      medianWidth: 1.4,
    },
  },

  // Preserved provisional landmark/frontage anchors (NOT replaced by inner kerb intersections)
  junctionCorners: {
    northWest: { x: -17, z: -15, landmark: 'WOLO Hotel frontage' },
    northEast: { x: 18, z: -14, landmark: 'Lot 10 frontage' },
    southEast: { x: 17, z: 16, landmark: "McDonald's Bukit Bintang frontage" },
    southWest: { x: -16, z: 15, landmark: 'Sungei Wang Plaza frontage (BB Plaza demolished 2015)' },
  },

  sidewalks: {
    width: 10,
    minApronDepth: 6,
    kerbThickness: 0.35,
    rampLength: 1.6,
    tactileWidth: 0.6,
    scrambleCornerInset: 0.45,
    // Match the supplied top-view screenshot and its screen orientation.
    // In the current rendered scene these are the upper-right and lower-left returns.
    // Dimensions remain provisional; road corridors and markings are unchanged.
    cornerRadius: 7,
    cornerFootprints: {
      northWest: { depthA: 24, depthB: 22, maxDepth: 26 }, // WOLO Hotel — top-right in the supplied top view
      southEast: { depthA: 24, depthB: 22, maxDepth: 26 }, // McDonald's — bottom-left in the supplied top view
    },
  },

  scramble: {
    bandWidth: 3.4,
    perimeterBandWidth: 2.8,
    colorHex: 0xf4c418,
  },

  markings: {
    laneLineWidth: 0.18,
    stopLineWidth: 0.55,
    colorHex: 0xf2f4f7,
  },

  textures: {
    asphaltSize: 512,
    sidewalkSize: 512,
    maxAnisotropy: 8,
  },
};

export function getActiveTrafficPreset(config = ROAD_CONFIG) {
  return TRAFFIC_PRESETS[config.trafficPreset] ?? TRAFFIC_PRESETS[DEFAULT_TRAFFIC_PRESET];
}

/**
 * Computes the effective Y rotation for a corridor relative to the nominal intersection angle.
 * At default nominalIntersectionAngle = PI/2 and yaw = 0:
 * - sultanIsmail rotates by PI/2 (length along world X)
 * - bukitBintang rotates by 0 (length along world Z)
 */
export function getCorridorRotationY(corridor, config = ROAD_CONFIG) {
  const nominal = config.nominalIntersectionAngle ?? Math.PI / 2;
  const baseYaw = corridor.baseYaw ?? 0;
  const yaw = corridor.yaw ?? 0;
  const scale = nominal / (Math.PI / 2);
  return baseYaw * scale + yaw;
}

/**
 * Returns unit direction (dir) and left-hand normal (normal) vectors in world XZ for a corridor.
 * In Three.js right-handed coordinates with Y up, rotating local +Z by rotY gives:
 * dir = (sin(rotY), cos(rotY))
 * normal = (cos(rotY), -sin(rotY))
 */
export function getCorridorBasis(corridor, config = ROAD_CONFIG) {
  const rotY = getCorridorRotationY(corridor, config);
  const dir = { x: Math.sin(rotY), z: Math.cos(rotY) };
  const normal = { x: Math.cos(rotY), z: -Math.sin(rotY) };
  return { rotY, dir, normal };
}

function intersectLinesXZ(p1, d1, p2, d2) {
  // Solve p1 + t * d1 = p2 + u * d2 in 2D (x, z)
  const det = d1.x * d2.z - d1.z * d2.x;
  if (Math.abs(det) < 1e-6) {
    return null;
  }
  const rx = p2.x - p1.x;
  const rz = p2.z - p1.z;
  const t = (rx * d2.z - rz * d2.x) / det;
  return {
    x: p1.x + t * d1.x,
    z: p1.z + t * d1.z,
  };
}

function classifyQuadrant(point) {
  const isWest = point.x < 0;
  const isNorth = point.z < 0;
  if (isNorth && isWest) return 'northWest';
  if (isNorth && !isWest) return 'northEast';
  if (!isNorth && !isWest) return 'southEast';
  return 'southWest';
}

/**
 * Computes the four inner road-edge intersections of Jalan Sultan Ismail and Jalan Bukit Bintang,
 * keyed consistently to ['northWest', 'northEast', 'southEast', 'southWest'].
 */
export function computeInnerJunctionCorners(config = ROAD_CONFIG) {
  const corridorA = config.corridors.sultanIsmail;
  const corridorB = config.corridors.bukitBintang;

  const basisA = getCorridorBasis(corridorA, config);
  const basisB = getCorridorBasis(corridorB, config);

  const halfWA = corridorA.width * 0.5;
  const halfWB = corridorB.width * 0.5;

  const offsetsA = [-halfWA, halfWA];
  const offsetsB = [-halfWB, halfWB];

  const corners = {};

  for (const offA of offsetsA) {
    const pA = { x: basisA.normal.x * offA, z: basisA.normal.z * offA };
    for (const offB of offsetsB) {
      const pB = { x: basisB.normal.x * offB, z: basisB.normal.z * offB };
      const pt = intersectLinesXZ(pA, basisA.dir, pB, basisB.dir);
      if (!pt) continue;
      const key = classifyQuadrant(pt);
      corners[key] = pt;
    }
  }

  // Deterministic fallback guard in case extreme skew ever drops a quadrant
  const fallbackSigns = {
    northWest: { x: -1, z: -1 },
    northEast: { x: 1, z: -1 },
    southEast: { x: 1, z: 1 },
    southWest: { x: -1, z: 1 },
  };

  for (const key of QUADRANT_KEYS) {
    if (!corners[key]) {
      const s = fallbackSigns[key];
      corners[key] = { x: s.x * halfWB, z: s.z * halfWA };
    }
  }

  return {
    corners,
    basisA,
    basisB,
  };
}