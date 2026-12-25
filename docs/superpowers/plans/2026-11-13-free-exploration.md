# Camera orbit and self-guided campus exploration

User requests: orbit a selected building/coordinate; self-controlled free view, including first person; relocate first canteen beside the library on its dormitory side (explicitly confirmed).

Selections use an arc approach followed by slow orbit. A visible toggle pauses/resumes; manual gestures take control. Reduced motion disables automatic orbit, and tour pause freezes the view.

Two manual modes: first-person walking at 2.2 model units above terrain with building obstacles, and free flight with Q/E elevation. Both use WASD/arrows, heading-relative movement, dragging to look and on-screen movement buttons for phones. Flight can rise above the campus; walking follows terrain. Exit restores the view before manual exploration; selection/overview/tour exit manual mode. Blur, dialogs, UI focus, page hide and canceled pointers clear held movement. No pointer lock is needed.

The first canteen occupies the northwest space beside the library toward the dormitories, with real geometry clearance from all nearby buildings and the road. Its photo remains the original area reference without asserting the old position.

- [x] Test orbit math, heading-relative movement, walking terrain/obstacles, input release, and canteen clearance before implementation.
- [x] Implement free-view module and world navigation lifecycle.
- [x] Add accessible orbit/first-person/flight controls and responsive movement panel.
- [x] Relocate canteen and update current documentation.
- [x] Run tests/build, desktop/mobile browser verification, package and served-byte verification.
