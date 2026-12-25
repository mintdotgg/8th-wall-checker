import assert from "node:assert/strict";
import { test } from "node:test";
import { ends, featuresOf, modulesOf, mustBeRebuilt, verdictOf } from "../facts.mjs";

const read = (source, seen) => featuresOf(source, seen);

test("knows which hosts end", () => {
  for (const host of ["apps.8thwall.com", "cdn.8thwall.com", "brand.8thwall.app", "8th.io"]) assert.equal(ends(host), true, host);
  for (const host of ["8thwall.org", "my8thwall.com", "example.com"]) assert.equal(ends(host), false, host);
});

test("reads A-Frame scenes", () => {
  assert.equal(read('<a-scene xrweb="disableWorldTracking: false"><a-entity>').floor, true);
  assert.equal(read('<a-scene xrweb="disableWorldTracking: true">').floor, false, "a scene that only follows pictures");
  assert.equal(read('<a-scene xrface="allowedDevices: any">').face, true);
  assert.equal(read('<a-scene xrlayers>').sky, true);
  assert.equal(read('<a-scene xrhand="allowedDevices: any">').hands, true);
  assert.equal(read('<xrextras-named-image-target name="poster">').pictures, true);
});

test("reads three.js code and what the running page showed", () => {
  assert.equal(read("XR8.FaceController.pipelineModule()").face, true);
  assert.equal(read("XR8.XrController.configure({disableWorldTracking:!0})").floor, false);
  assert.equal(read("", { used: { XrController: true } }).floor, true);
  assert.equal(read("", { used: { XrController: true, worldTrackingOff: true } }).floor, false);
  assert.equal(read("", { targets: ["poster"] }).pictures, true);
});

test("tells a scene that uses places from code that only knows the word", () => {
  assert.equal(read('<a-scene xrweb vps-coaching-overlay="wayspotName: Statue">').places, true);
  assert.equal(read('scene.removeAttribute("vps-coaching-overlay")').places, false);
  assert.equal(read("XR8.XrController.configure({enableVps:!0})").places, true);
  assert.equal(read("", { hosts: ["vps.nianticlabs.com"] }).places, true);
});

test("finds modules in the packed list and in addresses", () => {
  const packed = Buffer.from(JSON.stringify({ dependencies: [{ moduleId: "83148975-05a5-447f-835a-17b38c98aeda" }, { moduleId: "x", alias: "payments" }] })).toString("base64");
  assert.deepEqual(modulesOf(`<meta name="8thwall:dependencies" content="${packed}">`), ["shared-ar", "payments"]);
  assert.deepEqual(modulesOf("https://cdn.8thwall.com/web/modules/v1/aaf96d29-04a6-49ac-b19b-488c5a947851/module.js"), ["lightship-maps"]);
});

test("names what must be built anew, and leaves small modules out", () => {
  const features = { ...read("<a-scene xrhand enableVps: true>"), modules: ["reflections", "shared-ar"] };
  assert.deepEqual(mustBeRebuilt(features), ["hand tracking", "places (VPS)", 'module "shared-ar"']);
});

test("gives one clear sentence", () => {
  const plain = read("<a-scene xrweb >");
  const page = { offline: false, hosted: false, engine: "", endingFiles: 0, features: plain };
  assert.equal(verdictOf({ ...page, offline: true }).code, "offline");
  assert.equal(verdictOf(page).code, "none");
  assert.equal(verdictOf({ ...page, engine: "free" }).code, "moved");
  assert.equal(verdictOf({ ...page, engine: "free", endingFiles: 3 }).code, "half-moved");
  assert.equal(verdictOf({ ...page, engine: "hosted", endingFiles: 5 }).code, "swap");
  assert.equal(verdictOf({ ...page, hosted: true, engine: "hosted", endingFiles: 5 }).code, "needs-files");
  assert.equal(verdictOf({ ...page, hosted: true, engine: "hosted", endingFiles: 5, features: { ...plain, hands: true } }).code, "rebuild");
  const framed = verdictOf({ ...page, frames: ["https://brand.8thwall.app/x/", "https://brand.8thwall.app/y/"], endingFiles: 40 });
  assert.equal(framed.code, "frame");
  assert.equal(verdictOf({ ...page, links: ["https://8th.io/abc12"] }).code, "links");
  assert.match(framed.text, /2 projects from brand\.8thwall\.app/);
});
