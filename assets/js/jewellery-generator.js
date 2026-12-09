import { registerSettingSurfaces } from "./setting-reflections.js";
import { buildJewellerySpec, physicalMetadata, WORLD_UNITS_PER_MM } from "./jewellery-spec.js?v=20260911-construction-v32";
import { createSeededRandom } from "./design-session.js?v=20260912-side-settings";
import { fitProngsToGems } from "./setting-contact.js?v=20260911-construction-v32";

function describeAssembly(THREE, piece) {
  piece.updateMatrixWorld(true);
  let focalStone = null;
  let widthMm = 0;
  piece.traverse((part) => {
    if (!part.isMesh) return;
    const flags = part.userData;
    flags.partRole = flags.manufacturing?.role || (flags.isGem ? "gemstone" : flags.isProng ? "prong"
      : part.name || (part.material?.userData.metalAppearance ? "metal" : "detail"));
    const width = part.geometry.userData.dimensionsMm?.width || 0;
    if (flags.isGem && width > widthMm) {
      widthMm = width;
      focalStone = part;
    }
  });
  // Built assemblies stand alone here. Include the root's mm-to-world scale
  // before recording the girdle centre and the outward table normal.
  const mount = focalStone ? {
    positionMm: new THREE.Vector3().setFromMatrixPosition(focalStone.matrixWorld).divideScalar(WORLD_UNITS_PER_MM).toArray(),
    tableNormal: new THREE.Vector3(0, 0, 1).transformDirection(focalStone.matrixWorld).toArray(),
    widthMm
  } : null;
  piece.userData.focalMount = mount;
  return focalStone;
}

// The adapters supply existing family geometry. Camera, catalogue, and shop
// configuration have no part in resolving dimensions, seeding or fitting.
export function createJewelleryGenerator(THREE, normalize, families) {
  return function generate(design, options) {
    const state = normalize(design);
    const spec = buildJewellerySpec(state);
    const random = createSeededRandom(`${state.seed}:construction`);
    const piece = families[state.piece]({ state, spec, random, wearable: options?.wearable ? options : null });
    const contacts = fitProngsToGems(THREE, piece, WORLD_UNITS_PER_MM);
    piece.userData.jewellerySpec = spec;
    piece.userData.physical = physicalMetadata(spec);
    piece.userData.unitsPerMm = WORLD_UNITS_PER_MM;
    const focalStone = describeAssembly(THREE, piece);
    if (focalStone) registerSettingSurfaces(THREE, piece);
    return { piece, spec, contacts, focalStone };
  };
}
