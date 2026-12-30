# Shader programs: finding and preventing compile stutters

This is three.js r180 (`0.180.0`) with a small patch, on branch `r180-shader-compile` of `eelstork/three.js`.
It exists to answer three questions about any application built on `WebGLRenderer`:

1. Which shader programs does it compile, when, for what, and why?
2. Does it compile any at the wrong time, when a held frame shows as a stutter?
3. When a frame comes late, was that a shader program or something else?

A shader program compiled while the application runs holds the frame that first draws with it. The rule that
works in every browser is: **compile what will be needed while it does not show** (loading, a transition, the
moment something is made), **and compile nothing afterwards**. The tooling here makes that rule checkable.

## Install

```json
"three": "github:eelstork/three.js#r180-shader-compile"
```

Keep `@types/three` at `^0.180.0`. The two addons ship their own typings. What the patch adds to the renderer
itself is not in `@types/three`; a TypeScript project that touches it adds this once, in a `.d.ts` of its own:

```ts
import type { Material, Object3D, RenderTarget } from 'three';

declare module 'three' {
  interface WebGLRenderer { asyncShaderCompile: boolean }
  interface RenderTarget { asyncShaderCompile: boolean }
  interface WebGLDebug {
    onProgramCreated: ((program: { id: number }, info: { material: Material; object: Object3D; renderTarget: RenderTarget | null; parameters: Record<string, unknown>; time: number }) => void) | null;
    onProgramFirstUse: ((program: { id: number }, info: { ready: boolean; time: number }) => void) | null;
  }
}
```

## What is added

| | |
| --- | --- |
| `renderer.debug.onProgramCreated`, `onProgramFirstUse` | The renderer tells of each program as it is compiled and as it is first drawn. |
| `ProgramWatch` (`three/addons/utils/ProgramWatch.js`) | Keeps what the renderer tells, with the application's phase; knows when compiling is allowed; reports. **Use this, not the two callbacks.** |
| `createWebGLStub`, `stubPage` (`three/addons/utils/WebGLStub.js`) | A WebGL2 context that draws nothing: the renderer, and so a whole application, runs in Node.js with no graphics card. |
| `renderer.compileAsync()` | Now resolves once each program has also been used a first time, so the frame that first draws waits for nothing. |
| `renderer.asyncShaderCompile` (on) | Leaves out of a frame what is still compiling. **Chrome and Edge only**: Firefox has no background compile, Safari's is unproven. A bonus where it works; never the fix. |

## Wiring, once per application

```js
import { ProgramWatch } from 'three/addons/utils/ProgramWatch.js';

const watch = new ProgramWatch( renderer, { strict: STRICT } ); // right after the renderer is made
watch.start();                                                 // in a browser: times frames

watch.phase = 'loading';   // any words of the application's own
// ... everything made, and compiled: see "Fixing" ...
watch.phase = 'play';
watch.allowed = false;     // from here on, a compile is a violation

// whenever compiling is all right again (a loading screen, a transition):
watch.phase = 'loading level 2';
watch.allowed = true;
```

`phase` is only a label. `allowed` is the flag. Give materials and objects a `name`: reports are only as good
as the names in them (an unnamed one reads `Mesh (CylinderGeometry), at Scene > Group > Group > Mesh`).

## Use 1: checks an agent runs

A `strict` watch throws where the violation happens. The run breaks, and the message says what to fix:

```
THREE.ProgramWatch: shader program compiled while not allowed (phase "fight").
  program: basic, for MeshBasicMaterial "beam"
  object: Mesh "laser" (CylinderGeometry), at Scene > Group "shots" > Mesh "laser"
  drawn to: canvas
  why new: differs from the nearest earlier program in opaque: false (was true)
```

`strict` is for tests: the renderer is not left in a state to go on from.

**Without a browser or a graphics card** (Node.js with jsdom; fastest, and exhaustive runs are affordable):

```js
import { createWebGLStub, stubPage } from 'three/addons/utils/WebGLStub.js';

const stub = createWebGLStub( { parallel: false } );
const restore = stubPage( stub );   // canvases give the stub; 2D paint, sound and fonts do nothing
// start the application as the page does, with STRICT on; drive it through what a player does;
// any compile at the wrong time throws out of the frame that caused it
restore();
```

The stub compiles and counts as a real context would, so which programs are made, and when, is the same as in
a browser. It draws nothing and its timings mean nothing. An application that needs workers, WebAssembly or the
network to start may be easier to check in a browser.

**In a browser test** (headless with software rendering, or on a GPU): turn `strict` on for the test, from a
query parameter or a global. The throw surfaces as a page error, which a test that asserts "no page errors"
already fails on. No new test is needed for paths that tests already walk.

`firstUse: true` also counts a program compiled in time but first drawn while not allowed. It forces the
warm-up to be complete (see `compileAsync` below). Start without it.

## Use 2: a report from a play session

Weaker than a check, since it only sees what that session did, but it is the only source of real timings on
real devices. Leave `strict` off, and send the report wherever it will be read:

```js
addEventListener( 'pagehide', () => navigator.sendBeacon( url, JSON.stringify( watch.report() ) ) );
console.log( watch.text() );   // the same, in words
```

`report()` is plain data: `{ environment, totals, phases, violations, hitches, programs }`.

A real one, from a game on software rendering (so its frames are slow), with one effect left uncompiled on purpose:

```
THREE.ProgramWatch: 27 programs compiled (16.4 ms to make, 160.4 ms waited for at first drawing), 2 violations.
  2 first drawn while not allowed (11.2 ms waited).
  706 frames timed, usually 239.2 ms apart; 3 hitches, 0 with a program compiled in it.
  three r180 on ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device ...)); background compile not available; Mozilla/5.0 ... HeadlessChrome/159
  phase "title": 25 programs compiled, 22 first drawn (144.7 ms waited), 0 violations, 1 hitch (1466.5 ms, of which programs 0.0 ms)
  phase "driver": 0 programs compiled, 1 first drawn (4.5 ms waited), 0 violations, 1 hitch (866.6 ms, of which programs 0.0 ms)
  phase "machine": 0 programs compiled, 0 first drawn (0.0 ms waited), 0 violations, 0 hitches (0.0 ms, of which programs 0.0 ms)
  phase "boarding": 0 programs compiled, 0 first drawn (0.0 ms waited), 0 violations, 1 hitch (616.7 ms, of which programs 0.0 ms)
  phase "fight": 2 programs compiled, 2 first drawn (11.2 ms waited), 2 violations, 0 hitches (0.0 ms, of which programs 0.0 ms)
THREE.ProgramWatch: shader program compiled while not allowed (phase "fight").
  program: basic, for MeshBasicMaterial
  object: Mesh (CylinderGeometry), at Scene > Group > Group > Mesh
  drawn to: canvas
  why new: differs from the nearest earlier program in opaque: false (was true)
```

It says: two programs were compiled mid-fight, and which; and the three hitches were not shaders.

How to read it:

- **`violations`**: what was compiled when it should not have been, each with the message above. Fix these first.
- **`hitches`**: frames that came late *for that device* (at least 50 ms, and 2.5 times its usual frame). Each
  has `time` and `shader`, the milliseconds of it that went to programs. **A hitch with no shader time is not a
  shader problem**: look at what the application was building or uploading in that phase.
- **`totals.firstDrawnLate`, `waitedLate`**: programs compiled in time but first drawn in play, and what that
  cost. This is the number that matters on Firefox and on drivers that leave work to the first draw.
- **`environment`**: browser, GPU, and whether the browser compiles in the background.
- **`programs`**: everything compiled, with `phase`, `why`, `made`, and `used`.

## Fixing what it finds

| It says | Cause | Fix |
| --- | --- | --- |
| compiled while not allowed, `the first program of this shader` | Something is made late, or made early but first *seen* late (hidden, off screen, behind the camera). | Compile it when it is made: `renderer.compile( object, camera, scene )`, which does not need it visible. Behind a loading moment, `await renderer.compileAsync( object, camera, scene )`. |
| the same, for something made on demand (an effect, a shot) | Its material does not exist until first needed. | Make one at start, hidden, and compile it with the rest. |
| `differs from the nearest earlier program in …` | A variant of a program you already have. The switch names the cause. | See the switches below. Usually: stop the switch from changing, so one program serves. |
| first drawn while not allowed, with time waited | Compiled, but never used before play. | `await renderer.compileAsync( … )` before play: it now completes the first use. |
| hitches with no shader time | Not shaders. | Out of scope here: profile what that phase builds on the main thread. |

Switches seen most often, and what flips them:

| Switch | Flipped by |
| --- | --- |
| `numDirLights`, `numPointLights`, `numSpotLights`, `numHemiLights`, `num…Shadows` | A light added, removed, or its `visible` or `castShadow` toggled. Every lit material recompiles. Keep a fixed set of lights; turn one off with `intensity = 0`. |
| `useFog`, `fogExp2`, `envMap`, `toneMapping`, `shadowMapEnabled`, `shadowMapType` | Scene or renderer state changed after start. Set it once. |
| `outputColorSpace`, `toneMapping` | The same material drawn to the canvas and to a render target. Compile with the target bound that it will be drawn to. |
| `skinning`, `instancing`, `batching`, `morphTargets` | One material shared by different kinds of object. Expected; compile each pairing. |
| `opaque`, `alphaTest`, `doubleSided`, `flipSided`, `map`, `normalMap`, … | A material property changed at run time (`transparent`, `side`, a texture set late), or `material.needsUpdate` set. Change uniforms, not switches: `opacity`, a 1×1 texture in place of none. |
| `vertexColors`, `vertexTangents`, `vertexAlphas` | Geometries of one material with different attributes. Give them the same set. |

Two things `compile()` does not do: it compiles for the lights and the render target in place *when it is
called*, so call it with those as they will be; and it does not make the shadow pass's own programs, which are
compiled the first time a shadow map is drawn.

## Limits

- A check only breaks on paths a test walks; a report only shows what a session did.
- What a driver does on a program's very first draw cannot be seen as such. It shows as hitch time with a
  first drawing in it.
- Nothing here has yet been measured on a real GPU, in Firefox, or on a phone or tablet. That is what the
  session report is for.

## Tests

`npm run test-unit` and `npm run test-unit-addons` run in Node.js; `npm run test-e2e-programs` runs in a
browser (`PUPPETEER_EXECUTABLE_PATH` names one).
