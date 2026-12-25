# Campus landscape, lighting and mobile refinement

User scope: seven requested corrections, implemented in the existing Vite/Three.js campus with supplied branding, photos, directory and time/weather controls retained.

## Design and acceptance

- Mobile landscape entry requests fullscreen/orientation where available, handles rejection, and offers rotation guidance elsewhere. Real portrait/landscape layouts remain usable at390×844,844×390,740×390,568×320.
- Stadium gains four shadow-free floodlights, emissive lenses and soft field illumination following continuous campus time. A stepped flag platform with poles and a red flag sits clear of running lanes and the playing pitch.
- 景观山 gains an explicit label and a rest deck/seats on the existing graded terrace; access paths remain open.
- Streetlights follow every rendered road section, hill path and entrance road, with ground heights sampled and repeated positions removed. Instancing keeps lamp geometry and ground illumination inexpensive.
- Gate driveway joins a new outside street with markings/sidewalks; western connection grades into the existing lower highway. This is a requested visual addition with estimated dimensions.
- Confirmed zoom conflict: near/far1/5500 with overlapping facade faces only0.005–0.015 apart. Separate the surfaces and use logarithmic depth throughout built-in and custom shaders; verify orbit/zoom at several distances with rain enabled.

## Work ownership and checks

- [x] Investigate existing scene, depth conflict and unlit stadium; no zoom visibility toggle found.
- [x] UI agent:main/ui/style/icons plus orientation helper and meaningful API-rejection tests.
- [x] Stadium agent:buildings/stadium-details plus environment/placement/resource tests; root integrates BuildingKit environment hook.
- [x] Landscape agent:landscape plus road coverage, rest platform and gate connectivity tests.
- [x] Root:world/environment shader depth integration, landmark label integration, review and test/build verification.
- [x] Browser QA:mobile orientations, nighttime football turf, flag platform, hill rest deck/name, road lighting, entrance street and repeated zoom sweeps. Save current screenshots.
- [x] Rebuilddist, refresh deployment ZIP, confirm temporary public preview serves new build, update project status and delivery notes.

No worktree or commits:repository has an unborn branch and the current untracked working files are the live project served by existing preview processes. Edits use separate file ownership and preserve current work.

## Follow-up included

- [x] User additionally requested outdoor court lighting. Six existing fixtures now have emissive lenses and two broad shadow-free lights cover tennis/basketball areas. Three environment, coverage and disposal regressions added.
- [x] Independent review identified missing common shader definitions; added them to all three custom vertex shaders before log-depth chunks. Actual GPU rain/field/pool rendering then verified.
- [x] Browser found a static-position directory button at844px and panel/weather overlap; corrected explicit landscape positioning and moved weather controls below the timebar while panels are open.568px panel width248px preserves control access.
