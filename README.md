# 8th Wall checker

8th Wall, the platform for AR in the browser, switches its servers off after **February 28, 2027**. This tool opens your AR page the way a phone would and tells you what will stop, and whether the project can be moved to your own server.

```
$ node check.mjs https://8thwall.8thwall.app/flyer-aframe/

  Title             A-Frame: Image Targets Flyer
  Kept by           8th Wall, project "flyer-aframe"
  Address           8thwall.8thwall.app ends with 8th Wall. Printed codes that lead there need a new address.
  Engine            apps.8thwall.com/xrweb, version 24.1.5.2165
  Uses              picture targets (model-target)
  Stops             cdn.8thwall.com: 18 files, 4.3 MB; 8thwall.8thwall.app: 5 files, 2.9 MB; apps.8thwall.com: 2 files
  VERDICT           Can be moved with the project files. No export? Whoever held the 8th Wall account can ask Niantic for them until August 31, 2027.
```

## Start

You need Node 22 or newer.

```
git clone https://github.com/mintdotgg/8th-wall-checker
cd 8th-wall-checker
npm install
npx playwright install chromium
node check.mjs https://your-page.com/ar
```

You can give it several addresses at once. `--files` lists every file that stops, and `--json` prints everything it found, for example for a list of client projects. It opens each page once, with a test picture as the camera. It saves nothing and sends nothing anywhere.

## What stops after February 28, 2027

| What your page uses | What happens |
|---|---|
| A page at `name.8thwall.app` | It goes offline, and so does every printed code that leads there |
| Your own domain, project kept by 8th Wall | The page goes offline, but the address is yours. Point the domain to a new server, and the codes keep working |
| A page on your own server that loads `apps.8thwall.com/xrweb` | The page stays, the AR doesn't start any more |
| Files from `cdn.8thwall.com` or `static.8thwall.app` | They're gone: scripts, fonts, light pictures, the unpacker for 3D models |
| Short links and codes at `8th.io` | 8th Wall hasn't said what becomes of them, and you can't change where they lead. Plan new codes |

Source: [8th Wall's migration questions](https://8thwall.org/docs/migration/faq).

## Your project files aren't lost

You can't log in or export any more, but Niantic keeps all project files until **August 31, 2027**. Whoever held the 8th Wall account can ask for them by email: `privacy@nianticspatial.com`, subject "8th Wall Data Recovery Request", with the account's email address and the names of the projects. If an agency held the account, the agency has to ask. ([8th Wall's page about it](https://8thwall.org/legacy-policies/data-requests))

The checker prints the project's name, so you know what to ask for.

## What can be moved

We moved 8th Wall's own open examples to our server and ran them with every 8th Wall address blocked.

| Kind | Result | What it needs |
|---|---|---|
| Pictures on paper, posters, packaging (flat picture targets) | works | the [open-source engine](https://github.com/8thwall/engine) or the free engine file, both tested |
| Face effects | works | the same, both tested |
| Sky effects | works | tested with the free engine file; the open-source engine has them too, by its documents |
| Floor (world) tracking | works | the free engine file, [`@8thwall/engine-binary`](https://www.npmjs.com/package/@8thwall/engine-binary). The open-source engine doesn't have it |
| Projects made in 8th Wall Studio | works, one example with seven picture targets | builds on the command line, without the desktop app |
| Video recording | works | the films end with a card that names 8th Wall. We didn't try the photo button |
| Hand tracking, places (VPS), Lightship Maps, shared AR, payments, backend functions | **doesn't move** | must be built anew with something else |

Tested on December 25, 2026, in Chrome set up as an Android phone, with a filmed camera. **We haven't tested on real phones.** Do that before you switch, on an iPhone and on Android.

## How to move a project

1. **Get the files**: your export, or Niantic's answer to the request above. A page on your own server already has them.
2. **Swap the engine.** Copy the `dist` folder of `@8thwall/engine-binary` to your server and replace the script from `apps.8thwall.com/xrweb`:
   ```html
   <script async crossorigin="anonymous" src="/external/xr/xr.js" data-preload-chunks="slam"></script>
   ```
   `slam` is for picture targets and the floor, `face` for faces. Sky effects need neither. A visitor loads 7 to 9 MB, so let your server send it compressed.
3. **List the picture targets yourself.** They no longer load on their own: pass their data to `XR8.XrController.configure({ imageTargetData: [...] })` when the page starts.
4. **Bring the helpers along**: A-Frame, XRExtras, the landing page and the coaching overlay. They're MIT, in your export or on npm.
5. **Look for what's left.** Search all files for `cdn.8thwall.com` and `static.8thwall.app`.
6. **Run the checker on the new page.** It should say "Already moved".
7. **Change the address**: your domain's entry, or new codes.

8th Wall's own guides: [projects on your own server](https://8thwall.org/docs/migration/self-hosted), [projects kept by 8th Wall](https://8thwall.org/docs/migration/8thwall-hosted).

## Traps we fell into

- **An export isn't enough.** 8th Wall's own examples still ask `cdn.8thwall.com` for light pictures and for the Draco unpacker ([known issue](https://github.com/8thwall/engine/issues/6)). Today everything looks fine. Without that server, objects turn dark or 3D figures are missing, and nothing warns you. Test with all 8th Wall addresses blocked.
- **The engine must be ready before the scene starts.** If it isn't, you see a camera picture and nothing else.
- **Files from `cdn.8thwall.com` arrive compressed.** Fetch them with `curl --compressed`, or you save garbage.
- **`name.8thwall.app` answers "200 OK" for dead projects, too.** Open the page, or run the checker.
- **Studio's build leaves out the `external` folder.** Copy it into `dist` by hand.
- **Old projects run on old engines.** With the new file they jump to the newest version, so compare them scene by scene.

## The engine's license

The open-source engine is MIT. The engine file with floor tracking is free as well, but it isn't open source: you may use it unchanged, as part of your own project or a client's, and you can't sell the engine itself. Read [8th Wall's explanation](https://8thwall.org/docs/engine/license) and the license inside the package. Its owner can end it, so nobody can promise you that floor tracking stays free forever.

## Would you rather have it done?

[Mint](https://mint.gg/made-to-order#request) moves projects at a fixed price: $990 for the first one, $490 for each further one, paid once, after you've tested it on your own phones. Send us the address and we tell you first, free, whether it can be moved.

Mint has no connection with Niantic or 8th Wall. Found a page that the checker reads wrongly? Please [open an issue](https://github.com/mintdotgg/8th-wall-checker/issues) with its address.
