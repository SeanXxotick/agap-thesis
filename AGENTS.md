# Agap - Shared Agent Context & Project Rules

This repository is the live single source of truth for **Group 5 (BulSU BSM-CS 3A, MAT 399c Thesis I & II)**.

## 1. Required Reading at Session Start

Before answering technical questions, editing code, or drafting thesis text, read:

1. `PROJECT_NOTES.md` (locked title, scope guardrails, data inventory, decision log, active checklist)
2. `docs/chapter1_sop.md` (final Statement of the Problem synced with Google Docs)
3. `references/bulsu_related_titles.md` and `references/anchor_literature.md` (when working on novelty, RRL, or methodology)

## 2. Live External Documents

- **Google Doc (Thesis I):** https://docs.google.com/document/d/1aH5-9VzOHa3Ce4JOUBhqPM-nLZX4GfQoy9LMySOW4a8/edit
  - Tab `t.0`: Topic Proposal
  - Tab `t.lfxg93n8x4p5`: SOP (Statement of the Problem)
- If your agent has Google Docs access, verify against the live doc before editing thesis prose. Keep `docs/chapter1_sop.md` synchronized with the SOP tab.

## 3. Non-Negotiable Project Guardrails

- **Official Title:** *Agap: A Web-Based Decision Support System for Flood-Scenario Pre-Positioning and Routing of Rescue Vehicles in Bulacan Province Using Rainfall-Driven Flood Scenario Prediction and Robust Maximal Covering Location Optimization*
- **Spatial Scope:** Bulacan Province (24 LGUs, ~569 barangays). Single partner office: Bulacan PDRRMO (Capitol Compound, Malolos).
- **Operational Scope:** Pre-storm vehicle pre-positioning and advisory routing only. Never frame Agap as live real-time emergency dispatch.
- **Current Math & Engineering Decisions (With Rationale & Change Rule):**
  - *Change Rule:* Do not silently revert, simplify, or override the decisions below. If you find a real flaw or new Phase 2 evidence that invalidates a decision, explain why the recorded rationale no longer holds, get explicit approval from the user first, and then update both the code and `PROJECT_NOTES.md` (Decision Log). Full audit history for `LR-001` through `LR-012` lives in `docs/BUGFIX_AND_CLEANUP_REPORT.md`.
  - **Flood-exposed demand weights only:** Weight storm scenarios by flood-exposed barangay population `w_{i,s}`, never raw total population (prevents dry upland SJDM from absorbing flood rescue trucks).
  - **Relative Minimax Regret + Relative Maximin + Normal/HQ trigger (`LR-001`):** Use dimensionless relative regret (`(C_s* - C(x,s)) / C_s*`) and relative maximin (`C(x,s) / W_s`) strictly over active flood scenarios, never mixing `Normal` dry-day population into flood MILP. Trigger "Remain at Normal / HQ Operations" when `P(Normal) >= 0.85` and `100-yr` stress is OFF.
  - **Exact 2-step lexicographic HiGHS solve (`LR-002`):** Lock the primary optimum (`r*` or `z*`) in Pass 1, then maximize expected exposed coverage in Pass 2 within `1e-6` tolerance. Do not reintroduce heuristic penalty weights like `tieBreakEps = 0.001`.
  - **Separate `J_dry(s)` vs. `J_S` hub domains (`LR-003`):** Compute single-scenario clairvoyant ideals `C_s*` and the Deterministic MCLP baseline over `J_dry(s)` (hubs dry in scenario `s` alone) so toggling `100-yr` does not distort `C_5yr*` and Deterministic reflects hub-inundation risk; constrain Robust Stage 2 to jointly dry hubs `J_S`.
  - **Real independent runtime timers (`LR-004`):** Measure each optimization stage and baseline with independent warm-started `performance.now()` calls; never divide or estimate runtimes (no `solveTimeMs / 4`).
  - **Theorem 2 continuous `y_{i,s}` + binary min-heap Dijkstra (`LR-005`):** Mark only hub variables `x_j` as `Binary` in LP strings (keep `y_{i,s}` continuous in `[0, 1]`), and keep binary min-heap Dijkstra (`O((|V|+|A|) log |V|)`).
  - **Formal alpha-reliable ML-to-OR bridge (`LR-006`):** Select active scenarios via Daskin et al. (1997) `alpha = 0.85` cumulative probability prefix; keep the manual `100-yr` stress toggle as a hard worst-case constraint with ML probability `0` (do not inject fake probability mass).
  - **24h PAGASA Weather Advisory baseline (`LR-008`):** Use official 24-hour cumulative cutoffs (`50 / 100 / 200 mm` for Yellow / Orange / Red) and distinguish them from real-time 1h/3h PAGASA HRWS alerts (`7.5-15 / 15-30 / >30 mm/hr`).
  - **Phase 2 ML evaluation discipline (`LR-009`, `LR-010`):** Label flood tiers using physical PDRRMO/NDRRMC flood sitreps (exclude precautionary class suspensions), evaluate with **event-block cross-validation** (never random day splits), and distinguish ERA5+GloFAS hindcast evaluation from out-of-time forecast testing.
  - **Road-isolated flagging:** Explicitly flag barangays with zero passable land paths as **Road-Isolated (Water / Amphibious Rescue Needed)**; formal planner usability surveys remain out of scope (`LR-007`).
- **Software Architecture:** Static client-side Next.js PWA (`agap-web/`) running HiGHS WebAssembly MILP + TypeScript ML inference + Leaflet map, fed by offline Python preprocessing scripts (`agap-pipeline/`). No separate live Python backend server, no Capacitor, no auth/database bloat.
- **Data Discipline:** Synthetic/prototype data (`public/data/bulacan_prototype.json`) is strictly for Phase 1 code and UI testing, never for thesis Chapter 4 results.

## 4. Keep Group Knowledge Synced (Mandatory)

Whenever you finish a meaningful code change, data pull, literature finding, or scope decision:

1. Update the **Decision Log**, **Data Inventory**, or **Active Action Checklist** in `PROJECT_NOTES.md`.
2. Keep edits concise and human-readable.
3. Remind the user to `git commit` and `git push` so all four groupmates stay synced.

## 5. Repo & Writing Conventions

- Keep prose and code simple, feasible, and easy to defend in an oral exam.
- Never use em dashes in commits, PR text, or documentation files.
- Write short, imperative, human-style commit messages with no AI mentions or attribution trailers.
- Never commit `node_modules/`, `.next/`, or large raw GIS files (`.zip`, `.pbf`, `.shp`, `.tif`). Store raw archives in shared Drive and commit only scripts and compact exported JSON/GeoJSON files.
