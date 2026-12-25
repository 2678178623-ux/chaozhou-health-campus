# Campus names, photographs and environments implementation plan

**Goal:** Apply the supplied campus plan, provide a real photograph for every location, add independent night/rain controls and street lighting, and remove the 360° feature.

**Architecture:** Keep the existing Vite/TypeScript/Three.js campus. Environment rendering belongs to `environment.ts`, `landscape.ts` and `world.ts`; `main.ts` owns independent time/weather choices. `data.ts` supplies stable official plan numbers and captioned real images. UI details open the selected photograph at a larger size.

**Tech Stack:** TypeScript, Three.js, Vite, Vitest, Pillow for local reference crops.

- [x] Correct `src/data.ts` and `src/types.ts`: official names/numbers; archive the new plan; genuine captioned images on all records. Verify unique IDs/numbers, photo files, route references with `npm test -- tests/data.test.ts`.
- [x] Add `src/environment.ts` and integrate `src/world.ts`, `src/landscape.ts`, `src/campus.ts`: day/clear, day/rain, night/clear, night/rain; warm streetlights and ground pools, reduced motion and resource cleanup. Verify rendering state and cleanup in focused tests.
- [x] Update `src/main.ts`, `src/ui.ts`, `src/style.css`, `src/icons.ts`, `index.html`: independent accessible controls, full school name, stable directory numbers, captioned photo detail and enlarged photo dialog. Remove panorama source, state, actions, styles and obsolete tests while keeping original supplied media archives.
- [x] Run `npm test` and `npm run build`; review independent changes. 33 tests passed, including DOM integration for all place photos, environment combinations, search, tours and fallback.
- [x] Real browser visual and viewport verification completed in the continuation: desktop, 390x844, 844x390, 740x390 and 568x320; new day/sunset/night/rain screenshots are in docs/verification. See project-status.md.
- [x] Verify production HTTP response at4173 serves latest build and update README/project-status with behavior, evidence and reference limitations.

No commits or publication are requested. User's existing approval and current four explicit changes authorize continuing implementation.

## Continuation: sunset, time bar, roof labels and hill references

- [x] Continuous 24-hour lighting with day/sunset/night presets and independent rain.
- [x] All 27 rooftop names and plan numbers, selection/category visibility, safe picking and texture cleanup.
- [x] Latest three reference originals preserved, photo dialog tabs and hill angular paths/stairs/terraces implemented.
- [x] Responsive timeline, phone landscape overview framing, narrow landscape panels.
- [x] Independent review issues fixed; final 11 files / 44 tests and production build passed; browser production preview verified.
