# Directory, sky seam and exterior road grounding

User screenshots identify two concrete defects: directory rows/scrollbar extend across the canvas boundary, and exterior roads sit over empty sky rather than continuous terrain.

Root causes: desktop directory and viewport widths evolved independently; sky effects were limited to the smaller campus viewport; highway and frontage only had ribbon surfaces/narrow foundations outside the original ground polygon.

Correction: align the desktop viewport with a 24px gap after the directory, constrain list overflow, render a single full-page sky before the campus viewport, and fill the surrounding strip with a graded terrain ring and closed sidewalls. Keep the highway shoulder level, flatten its T junction before the gate ramp, and place highway markings along the actual polyline. Existing building positions and source references remain authoritative.

- [x] Reproduce missing terrain with failing raycast tests.
- [x] Build supporting terrain and correct road shoulders/junction/markings.
- [x] Align directory viewport and remove the rectangular sky boundary.
- [x] Run full tests and production build (71 passing tests).
- [x] Browser check desktop directory containment, complete western/southern roads, ground picking, night/rain, portrait and landscape.
- [x] Independent review, public/package verification and delivery screenshots.
