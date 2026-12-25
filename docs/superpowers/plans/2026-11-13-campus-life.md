# Campus atmosphere, focus and walking people

Continuation of the user's requested sunset glow, night stars, click-to-turn camera and walking people. The existing Three.js campus, continuous time controls and public preview are the integration points.

Design: render a lightweight procedural sky field behind the campus, with a soft golden sunset halo, gradual night stars and cloud suppression in rain. Use the existing paved, clipped campus routes for a small instanced population with articulated walking limbs. Use spherical camera interpolation for curved focus movements; ground clicks focus their actual raycast coordinate, and manual controls cancel movement. Reduced motion keeps people/stars still and applies camera changes immediately. Release all resources on disposal.

Plan:
- [x] Add behavior tests for time/weather visibility, route following, lifecycle and curved camera focus.
- [x] Implement sky effects and instanced pedestrians; connect their update/disposal to the world.
- [x] Implement curved camera transitions and ground picking without changing building selection.
- [x] Run tests and production build; verify sunset, night, rain, people, focus and mobile in the browser.
- [x] Refresh the existing authorized public preview/package and record verification.

Scope: visual atmosphere and representative campus activity; no real-time people data or astronomical sky simulation. No new hosting service or dependency.
