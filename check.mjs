#!/usr/bin/env node
// Opens a page once, the way an Android phone would, and says what it takes from 8th Wall, what stops after
// February 28, 2027, and whether the project can be moved to your own server.
// The camera is a test picture, nothing is saved, and nothing is sent anywhere.
//
//   node check.mjs https://example.8thwall.app/project/ [more addresses] [--files] [--json]

import { ends, featuresOf, isNianticCloud, LAST_DAY, verdictOf } from "./facts.mjs";

const { chromium } = await import("playwright").catch(() => import("playwright-core"));

const LIMIT = 100_000; // one page may take this long, in milliseconds
const PHONE = {
  viewport: { width: 412, height: 780 },
  isMobile: true,
  hasTouch: true,
  permissions: ["camera", "microphone", "geolocation", "accelerometer", "gyroscope", "magnetometer"],
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
};
const FLAGS = [
  "--use-fake-ui-for-media-stream", // say yes to the camera question
  "--use-fake-device-for-media-stream", // a test picture instead of a real camera
  "--autoplay-policy=no-user-gesture-required",
  "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", // 3D without a graphics card
];
const START_BUTTON = /^\s*(tap to )?(start|enter|begin|launch|play|continue|allow|accept|ok|go|let'?s go|open|view in ar|start ar|開始|スタート|iniciar)\b.{0,16}$/i;

/** Runs inside the page before its own code: moves the "phone" a little and notes which parts of the engine are used. */
function phoneInPage() {
  const seen = (window.__check = { camera: false, used: {}, targets: [] });
  const devices = navigator.mediaDevices;
  if (devices) {
    const original = devices.getUserMedia.bind(devices);
    devices.getUserMedia = wish => {
      if (wish?.video) seen.camera = true;
      return original(wish?.video ? { video: { width: 720, height: 960 }, audio: wish.audio || false } : wish);
    };
  }
  setInterval(() => {
    dispatchEvent(new DeviceMotionEvent("devicemotion", {
      acceleration: { x: 0, y: 0, z: 0 },
      accelerationIncludingGravity: { x: 0, y: 6.9, z: 6.9 },
      rotationRate: { alpha: 0.1, beta: 0.1, gamma: 0 },
      interval: 16,
    }));
    dispatchEvent(new DeviceOrientationEvent("deviceorientation", { alpha: 10, beta: 45, gamma: 0 }));
  }, 16);
  const watch = () => {
    for (const name of ["XrController", "FaceController", "HandController", "LayersController", "MediaRecorder"]) {
      const part = window.XR8?.[name];
      if (!part) continue;
      for (const method of ["pipelineModule", "configure"]) {
        const original = part[method];
        if (typeof original !== "function") continue;
        try {
          part[method] = function (options) {
            seen.used[name] = true;
            if (options?.enableVps) seen.used.vps = true;
            if (options?.disableWorldTracking) seen.used.worldTrackingOff = true;
            for (const target of [...(options?.imageTargets ?? []), ...(options?.imageTargetData ?? [])]) {
              seen.targets.push(typeof target === "string" ? target : target.name);
            }
            return original.apply(this, arguments);
          };
        } catch { /* a frozen part: the source still tells */ }
      }
    }
  };
  if (window.XR8) watch();
  else addEventListener("xrloaded", watch, { once: true });
}

async function look(browser, address) {
  const context = await browser.newContext(PHONE);
  await context.addInitScript(phoneInPage);
  const page = await context.newPage();
  const files = new Map(); // host -> { count, bytes, files: [addresses that stop] }
  const failed = new Set();
  const source = [];
  const waiting = [];
  let engine = "";
  let published = {}; // 8th Wall's own list of the project's picture targets

  page.on("dialog", dialog => dialog.accept().catch(() => {}));
  page.on("response", response => {
    const url = URL.parse(response.url());
    const request = response.request();
    if (!url || !url.protocol.startsWith("http") || request.serviceWorker()) return;
    const entry = files.get(url.host) ?? { count: 0, bytes: 0, files: new Set() };
    entry.count += 1;
    entry.bytes += Number(response.headers()["content-length"] ?? 0);
    if (ends(url.host)) entry.files.add(url.origin + url.pathname);
    files.set(url.host, entry);
    if (response.status() >= 400) failed.add(`${response.status()} ${url.host}${url.pathname.slice(0, 70)}`);
    if (request.frame() !== page.mainFrame()) return; // a project in a frame has an address of its own

    if (/\/xrweb$/.test(url.pathname)) engine = "hosted";
    else if (!engine && /@8thwall\/engine(-binary)?@|\/xr\.js$/.test(url.pathname)) engine = "free";

    if (url.host === "apps.8thwall.com" && /\/v\/\d+\//.test(url.pathname)) {
      waiting.push(response.json().then(data => { if (data.imageTargets) published = data; }).catch(() => {}));
    }
    const kind = request.resourceType();
    const library = /8frame|aframe|three|xr(extras)?[.-]|landing-page|coaching-overlay/.test(url.pathname); // their code names every feature, used or not
    if (kind === "document" || /_bundle\.js$/.test(url.pathname) || (kind === "script" && !ends(url.host) && !library)) {
      waiting.push(response.text().then(text => source.push(text.slice(0, 6_000_000))).catch(() => {}));
    }
  });
  page.on("requestfailed", request => {
    const reason = request.failure()?.errorText;
    const host = URL.parse(request.url())?.host;
    if (host && reason !== "net::ERR_ABORTED") failed.add(`${reason ?? "failed"} ${host}`);
  });

  let trouble = "";
  await page.goto(address, { waitUntil: "load", timeout: 45_000 }).catch(error => { trouble = error.message.split("\n")[0]; });
  await page.waitForTimeout(9_000);
  const read = () => page.evaluate(() => ({
    ...window.__check,
    version: window.XR8?.version?.(),
    frames: [...new Set([...document.querySelectorAll("iframe")].map(frame => frame.src).filter(src => /8thwall\.app|8th\.io/.test(src)))],
    links: [...new Set([...document.querySelectorAll("a[href]")].map(link => link.href).filter(href => /^https?:\/\/([\w-]+\.)?(8thwall\.app|8th\.io)\/./.test(href)))],
  })).catch(() => ({ camera: false, used: {}, targets: [], frames: [], links: [] }));
  let seen = await read();
  if (!seen.camera) { // many scenes wait for a press on "Start"
    await page.getByText(START_BUTTON).first().click({ timeout: 2_500 }).catch(() => {});
    await page.waitForTimeout(6_000);
    seen = await read();
  }
  await Promise.all(waiting);

  const meta = await page.evaluate(() => Object.fromEntries(
    [...document.querySelectorAll('meta[name^="8thwall:"]')].map(tag => [tag.name.slice(8), tag.content]),
  )).catch(() => ({}));
  const title = (await page.title().catch(() => "")) || "(none)";
  const at = new URL(page.url());
  await context.close();

  const text = source.join("\n").replace(/\\"/g, '"');
  const targets = [...new Set([
    ...(published.imageTargets ?? []).map(({ name, type }) => (type && type !== "PLANAR" ? `${name} (${type.toLowerCase()})` : name)),
    ...seen.targets,
  ])];
  const features = featuresOf(text, { used: seen.used, targets, hosts: [...files.keys()] });
  const ending = [...files].filter(([host]) => ends(host)).map(([host, entry]) => ({ host, ...entry, files: [...entry.files].sort() })).sort((a, b) => b.count - a.count);
  const hosted = !!(meta.workspace || meta.project || ends(at.host));
  const facts = {
    address,
    leadsTo: at.href.replace(/\/$/, "") === address.replace(/\/$/, "") ? undefined : at.href,
    title,
    trouble: trouble || undefined,
    hosted,
    project: meta.project,
    workspace: meta.workspace,
    ownDomain: !ends(at.host),
    host: at.host,
    engine,
    engineVersion: seen.version,
    frames: seen.frames,
    links: seen.links,
    targets,
    features,
    ending,
    nianticCloud: [...files.keys()].filter(isNianticCloud),
    failed: [...failed],
  };
  facts.verdict = verdictOf({
    offline: /App Not Available/i.test(title), hosted, engine, frames: seen.frames, links: seen.links, features,
    endingFiles: ending.reduce((sum, { count }) => sum + count, 0),
  });
  return facts;
}

function print(facts, withFiles) {
  const line = (label, value) => value && console.log(`  ${label.padEnd(18)}${value}`);
  const { features } = facts;
  const names = facts.targets.slice(0, 8).join(", ") + (facts.targets.length > 8 ? ` and ${facts.targets.length - 8} more` : "");
  const uses = [
    features.pictures && `picture targets${names ? ` (${names})` : ""}`, features.face && "face tracking", features.floor && "floor (world) tracking",
    features.sky && "sky effects", features.hands && "hand tracking", features.places && "places (VPS)", features.maps && "Lightship Maps",
    features.recording && "photo and video recording", features.modules.length > 0 && `modules: ${features.modules.join(", ")}`,
  ].filter(Boolean).join("; ");

  console.log(`\n${facts.address}`);
  line("Title", facts.title);
  line("Leads to", facts.leadsTo);
  line("Trouble", facts.trouble);
  if (facts.verdict.code !== "offline") {
    line("Kept by", facts.hosted ? `8th Wall${facts.project ? `, project "${facts.project}"` : ""}` : facts.engine || facts.ending.length ? "your own server" : "");
    line("Address", !facts.ownDomain ? `${facts.host} ends with 8th Wall. Printed codes that lead there need a new address.`
      : facts.hosted ? `${facts.host} is your own domain. Point it to the new server, and printed codes keep working.` : "");
    line("Engine", { hosted: `apps.8thwall.com/xrweb, version ${facts.engineVersion ?? "not started"}`, free: `the free engine file on ${facts.host}` }[facts.engine]);
    line("Uses", uses);
    line("Frames", facts.frames.join("\n" + " ".repeat(20)));
    line("Links to", facts.links.slice(0, 10).join("\n" + " ".repeat(20)));
    line("Made in Studio", features.studio ? "yes" : "");
    line("Stops", facts.ending.map(({ host, count, bytes }) => `${host}: ${count} file${count === 1 ? "" : "s"}${bytes > 100_000 ? `, ${(bytes / 1e6).toFixed(1)} MB` : ""}`).join("; "));
    line("Broken already", facts.failed.slice(0, 5).join("; "));
  }
  line("VERDICT", facts.verdict.text);
  if (withFiles && facts.ending.length > 0) {
    console.log("\n  Files that stop:");
    for (const { files } of facts.ending) for (const file of files) console.log(`    ${file}`);
  }
}

const addresses = process.argv.slice(2).filter(word => !word.startsWith("--"));
const json = process.argv.includes("--json");
const withFiles = process.argv.includes("--files");
if (addresses.length === 0) {
  console.log(`Usage: node check.mjs <address> [more addresses] [--files] [--json]\nSays what a page takes from 8th Wall and what stops after ${LAST_DAY}.`);
  process.exit(1);
}
const all = [];
for (const word of addresses) {
  const address = /^https?:\/\//.test(word) ? word : `https://${word}`;
  let browser;
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${LIMIT / 1000} seconds`)), LIMIT); });
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: FLAGS });
    const facts = await Promise.race([look(browser, address), late]);
    all.push(facts);
    if (!json) print(facts, withFiles);
  } catch (error) {
    all.push({ address, error: error.message.split("\n")[0] });
    if (!json) console.log(`\n${address}\n  could not be checked: ${error.message.split("\n")[0]}`);
  } finally {
    clearTimeout(timer);
    await Promise.race([browser?.close().catch(() => {}), new Promise(done => setTimeout(done, 5_000))]);
  }
}
if (json) console.log(JSON.stringify(all, null, 2));
process.exit(0);
