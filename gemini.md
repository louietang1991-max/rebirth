\# Project Rules: 多周目人生模擬《人生》(Rebirth Life)



\## 1. Tech Stack \& Architecture

\- \*\*Pure Frontend Only:\*\* Vanilla HTML5, CSS3, and ES6+ JavaScript (ES Modules). No heavy frameworks (React/Vue/Webpack) and no backend server required; must run directly via local HTTP server or static hosting.

\- \*\*Strict Data-Driven Design:\*\* Never hardcode game content (events, activities, NPCs, traits, world timeline) inside JS logic. All content must be loaded dynamically from `/data/\*.json` (and optional `/mods/\*` overrides).

\- \*\*Persistence:\*\* Use `localStorage` to separate \*\*Meta-Progression\*\* (cross-run scratch-card memory, unlocked traits, NPC familiarity, run count) from \*\*Current Run State\*\* (age, attributes, money, backpack layout, active card).



\## 2. Token-Saving \& Orchestration Protocol

\- \*\*Modular Execution:\*\* Build and test one module at a time (`state.js`, `backpack.js`, `scratchcard.js`, `engine.js`, `ui\_room.js`). Do not rewrite untouched files.

\- \*\*No Unnecessary Scans:\*\* Do not read large JSON data files unless modifying their schema. Rely on the schemas defined in `SPEC.md`.

\- \*\*Verification:\*\* After completing any UI or logic module, verify in the browser that there are zero console errors and that drag-and-drop / click interactions work smoothly.



\## 3. UI \& Localization

\- \*\*Language:\*\* Traditional Chinese (繁體中文) for all player-facing UI text, logs, and narrative content.

\- \*\*Visual Style:\*\* Clean 2D pixel-art aesthetic using CSS pixel borders, grid layouts, and crisp typography.

