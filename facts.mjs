// What a page tells about its 8th Wall project. Pure functions: text in, facts out. No browser, no network.

export const LAST_DAY = "February 28, 2027";
export const FILES_KEPT_UNTIL = "August 31, 2027";

/** Hosts that 8th Wall switches off after LAST_DAY. */
export const ends = host => /(^|\.)(8thwall\.com|8thwall\.app|8th\.io)$/.test(host);

/** Niantic's cloud services: places (VPS) and maps depend on them. */
export const isNianticCloud = host => /(^|\.)(nianticlabs\.com|nianticspatial\.com|lightship\.dev)$/.test(host);

/** 8th Wall modules that can be recognised by their id. An export never contains a module. */
const MODULES = {
  "aaf96d29-04a6-49ac-b19b-488c5a947851": "lightship-maps",
  "83148975-05a5-447f-835a-17b38c98aeda": "shared-ar",
  "b6dd7aae-c75b-41f2-b3fa-2dd7204a3cbe": "reflections",
  "ff29e086-d7d8-4892-8fdf-62f67369709a": "landing-page-studio",
};
/** Small modules that are quick to replace by hand. */
const SMALL_MODULE = /^(reflections|landing-page.*|.*xrextras)$/;

export function modulesOf(source) {
  const names = [];
  const packed = source.match(/8thwall:dependencies" content="([^"]+)/)?.[1];
  if (packed) {
    try {
      for (const { moduleId, alias } of JSON.parse(Buffer.from(packed, "base64").toString()).dependencies) {
        names.push(MODULES[moduleId] ?? alias ?? moduleId);
      }
    } catch { /* an unknown format: the ids below still help */ }
  }
  for (const [, id] of source.matchAll(/\/modules\/v1\/([0-9a-f-]{36})\//g)) {
    if (MODULES[id]) names.push(MODULES[id]);
    else if (names.length === 0) names.push(id);
  }
  return [...new Set(names)];
}

/**
 * Reads the features out of a project's source.
 * `seen` is what the running page showed: { used: {FaceController: true, …}, targets: ["name"], hosts: ["…"] }.
 */
export function featuresOf(source, seen = {}) {
  const has = (...patterns) => patterns.some(pattern => pattern.test(source));
  const used = seen.used ?? {};
  const cameraTypes = [...source.matchAll(/"?xrCameraType"?\s*:\s*"(\w+)"/g)].map(match => match[1]);
  const modules = modulesOf(source);

  const noWorld = used.worldTrackingOff || has(/disableWorldTracking["']?\s*[:=]\s*(true|!0)/);
  return {
    modules,
    studio: has(/web\/ecs\//, /@8thwall\/ecs/),
    pictures: (seen.targets?.length ?? 0) > 0 || has(/named-image-target|imagefound/),
    face: !!used.FaceController || cameraTypes.includes("face") || has(/\sxrface(=|\s|>)/, /FaceController\.(pipelineModule|configure)/),
    floor: !noWorld && (!!used.XrController || cameraTypes.includes("world") || has(/\sxrweb(=|\s|>)/, /XrController\.(pipelineModule|configure)/)),
    sky: !!used.LayersController || has(/\sxrlayers(=|\s|>)/, /LayersController\.(pipelineModule|configure)/),
    recording: !!used.MediaRecorder || has(/xrextras-capture|XR8\.MediaRecorder/),
    hands: !!used.HandController || cameraTypes.includes("hand") || has(/\sxrhand(=|\s|>)/, /HandController\.(pipelineModule|configure)/),
    places: !!used.vps || (seen.hosts ?? []).some(host => isNianticCloud(host) && /vps|wayspot/.test(host)) || has(/enableVps["']?\s*[:=]\s*(true|!0)/, /<named-wayspot|<a-scene[^>]*\svps-coaching-overlay[\s=>]/),
    maps: modules.includes("lightship-maps") || has(/<lightship-map/),
    backend: has(/8thwall\.app\/[^"']*\/api\/|\/_backend\//),
  };
}

/** The parts that the free engine file can't do. Each one has to be built anew. */
export function mustBeRebuilt(features) {
  const parts = [];
  if (features.hands) parts.push("hand tracking");
  if (features.places) parts.push("places (VPS)");
  if (features.maps) parts.push("Lightship Maps");
  if (features.backend) parts.push("backend functions");
  for (const name of features.modules) if (!SMALL_MODULE.test(name) && name !== "lightship-maps") parts.push(`module "${name}"`);
  return parts;
}

/**
 * One sentence on what to do. `page` is what the checker found:
 * { offline, hosted, engine: "hosted" | "free" | "", frames: [addresses], links: [addresses], endingFiles, features }
 */
export function verdictOf(page) {
  if (page.offline) return { code: "offline", text: "Already offline. 8th Wall says that this project is not available." };
  const rebuild = page.features ? mustBeRebuilt(page.features) : [];
  if (page.engine === "free" && page.endingFiles === 0) return { code: "moved", text: "Already moved. Nothing on this page comes from 8th Wall any more." };
  if (page.engine === "free") return { code: "half-moved", text: `Half moved. The engine is your own, but ${page.endingFiles} file(s) still come from 8th Wall.` };
  if (rebuild.length > 0) return { code: "rebuild", text: `Can't be moved as it is: ${rebuild.join(", ")} must be built anew. The rest can move.` };
  if (page.hosted) return { code: "needs-files", text: `Can be moved with the project files. No export? Whoever held the 8th Wall account can ask Niantic for them until ${FILES_KEPT_UNTIL}.` };
  if (page.engine === "hosted") return { code: "swap", text: "Can be moved now. The page is on your own server, only the engine and helper files must be replaced." };
  if (page.frames?.length > 0) {
    const what = page.frames.length === 1 ? "a project" : `${page.frames.length} projects`;
    return { code: "frame", text: `This page shows ${what} from ${new URL(page.frames[0]).host} in a frame. The page stays, the frame goes blank. Check the address in it too.` };
  }
  if (page.endingFiles > 0) return { code: "swap", text: `${page.endingFiles} file(s) come from 8th Wall, but no engine started. Copy them to your own server.` };
  if (page.links?.length > 0) return { code: "links", text: `This page itself is fine, but ${page.links.length} address(es) that it links to belong to 8th Wall. Check them too.` };
  return { code: "none", text: "No 8th Wall project found on this page." };
}
