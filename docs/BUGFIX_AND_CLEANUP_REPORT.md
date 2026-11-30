# Agap Thesis - Bugfix, Mathematical Audit, and Repository Cleanup Report

*Prepared: 30 November 2026 | Course: MAT 399c Thesis I & II (BulSU BSM-CS 3A, Group 5)*
*Resolves all 12 findings (`LR-001` through `LR-012`) from the internal pre-proposal review (`docs/agap_thesis_review.txt`).*

---

## Section 1: Executive Summary

Following the internal pre-proposal review (`docs/agap_thesis_review.txt`), Group 5's repository underwent a comprehensive engineering and mathematical audit covering the Phase 1 Next.js PWA prototype (`agap-web/`), the Technical Mathematics and Plain-English interactive guides (`docs/guides/`), the Statement of the Problem (`docs/chapter1_sop.md`), the master project notes (`PROJECT_NOTES.md`), the anchor literature log (`references/anchor_literature.md`), and the Bulacan PDRRMO partner data request letter (`letters/pdrrmo-data-request.tex`).

All **12 identified issues (`LR-001` through `LR-012`)** have been completely resolved, cross-checked for repo-wide consistency, compiled cleanly under TypeScript (`tsc --noEmit`) and Next.js 16 production static export (`npm run build`), and numerically verified against real HiGHS-WASM MILP solves.

### Plain-English Summary of What Was Fixed

| ID | Severity | Plain-English Summary of Fix |
|---|---|---|
| **LR-001** | Critical (Blocking) | Switched Minimax Regret and Maximin to dimensionless **relative (percentage)** formulations and added a formal **Normal/HQ standby trigger** so dry-day total population (3.7M, including dry upland SJDM) can never contaminate flood pre-positioning optimization. |
| **LR-002** | Major (Blocking) | Removed the heuristic `tieBreakEps = 0.001` penalty (which could sacrifice 500 to 3,700 residents of max regret) and implemented an **exact 2-step lexicographic HiGHS solve** guaranteeing strict primary optimality before breaking ties on expected coverage. |
| **LR-003** | Major (Blocking) | Fixed single-scenario clairvoyant ideals $C_s^*$ and the Deterministic MCLP baseline to optimize over $J_{\text{dry}}(s)$ (hubs dry in scenario $s$ alone) while keeping Robust Stage 2 strictly over jointly dry hubs $J_S$. Toggling `100-yr` no longer alters $C_{\text{5yr}}^*$, and Deterministic MCLP now realistically reflects hub-inundation risk if a storm escalates. |
| **LR-004** | Major (Blocking) | Eliminated the fabricated `solveTimeMs / 4` deterministic runtime and separated warm-started `performance.now()` timers across matrix prep, Stage-1 ideals, Stage-2 Pass 1 and Pass 2, standalone Deterministic solve, and Greedy heuristic. |
| **LR-005** | Major | Implemented **Theorem 2 verbatim** in LP generation (only hub variables $x_j$ are `Binary`; all coverage variables $y_{i,s}$ are continuous in `[0, 1]`) and upgraded client-side Dijkstra from $O(|V|^2)$ linear scan to an $O((|V|+|E|)\log|V|)$ **binary min-heap**. |
| **LR-006** | Major | Replaced ad-hoc `0.12` / `0.15` probability cutoffs with the formal **alpha-reliable uncertainty set** ($\alpha = 0.85$, Daskin, Hesse, & ReVelle, 1997), removed fake `0.10` probability injection on the manual `100-yr` stress test, and documented end-to-end ML-to-OR evaluation. |
| **LR-007** | Major | Synchronized `PROJECT_NOTES.md` Section 2, `docs/chapter1_sop.md`, `letters/pdrrmo-data-request.tex` (full locked title restored), and stale code comments (`0.10` vs. `0.0`), and explicitly scoped formal planner usability testing **out of scope** (aligned with SOP #4). |
| **LR-008** | Major | Distinguished official real-time 1h/3h PAGASA HRWS alerts (7.5-15 / 15-30 / >30 mm/hr) from official PAGASA 24-Hour Weather Advisory categories (Yellow 50-100 mm, Orange 100-200 mm, Red >200 mm), and unified exact `50 / 100 / 200 mm` cutoffs across code and guides. |
| **LR-009** | Major | Specified an auditable Phase 2 physical flood-tier labeling rubric from NDRRMC/PDRRMO sitreps (0 flooded LGUs = Normal; 1-5 lowland LGUs = 5-yr proxy; >=6 LGUs, >0.5 m depth, or impassable highways = 25-yr proxy), explicitly excluding precautionary class suspensions. |
| **LR-010** | Major | Explicitly framed ERA5 + GloFAS as a **hindcast / perfect-prognosis evaluation**, paired with an out-of-time Open-Meteo Historical Forecast (2022-2026) test plan and a +/-20% rainfall forecast-error sensitivity check. |
| **LR-011** | Minor | Tightened mathematical rigor in `agap_math_guide.html` (Eq. 5 intercept identifiability, directed arcs $A_s(v)$, defining $J_S$ before use, local NOAH discretization framing for the 0.55 speed proxy, and Krause et al. 2008 non-submodularity citation) and added missing citations to `references/anchor_literature.md`. |
| **LR-012** | Minor | Fixed the Plain-English interactive Bulacan toy map (`agap_plain_english_guide.html`) so "Best for 5-Yr Only", "Best for 25-Yr Only", and "Agap Relative Minimax Regret" are three strictly distinct plans with realistic non-zero relative regret trade-offs, and marked Hagonoy/Calumpit as road-isolated (boat rescue) in 25-yr rather than `exp25: 0`. |

---

## Section 2: Issue-by-Issue Technical Breakdown (`LR-001` to `LR-012`)

### LR-001: Scenario Demand Scale Mismatch & Normal-Day Trigger
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/robustMclp.ts` (lines 29-35, 288-347), `agap-web/src/components/AgapDashboard.tsx` (lines 88-90), `docs/guides/agap_math_guide.html` (lines 436-455), `docs/guides/agap_plain_english_guide.html` (line 710), `PROJECT_NOTES.md` (line 44).
  - `getFloodExposedDemand` returned raw total population (`3,701,000`, including dry upland SJDM) for `normal`, versus flood-exposed population `578,200` (`yr5`), `1,395,500` (`yr25`), and `1,995,300` (`yr100`). On borderline rainfall (`[50, 45, 35, 110]` mm), both `normal` and `yr5` entered `activeScenarios`.
- **Mathematical / Operational Root Cause:**
  - Mixing unnormalized `normal` (3.7M) with `yr5` (578k) under absolute regret $r \ge C_s^* - C(x, s)$ gave the dry scenario 6.4x greater magnitude, pulling rescue vehicles back to dry upland centers.
  - Across flood tiers alone, growing exposed totals ($W_{\text{5yr}} < W_{\text{25yr}} < W_{\text{100yr}}$) caused absolute regret to overweight `25yr`/`100yr` while causing absolute Maximin $z \le C(x, s)$ to bind on the mildest flood tier (`5yr`).
- **Exact Fix Implemented:**
  - Converted Model A to **Relative Minimax Regret**:
    $$r + \sum_{i \in I} \left(\frac{w_{i,s}}{C_s^*}\right) y_{i,s} \ge 1 \quad \forall s \in S, \quad r \in [0, 1]$$
  - Converted Model B to **Relative Maximin**:
    $$z - \sum_{i \in I} \left(\frac{w_{i,s}}{W_s}\right) y_{i,s} \le 0 \quad \forall s \in S, \quad z \in [0, 1]$$
    with an explicit duality remark in `agap_math_guide.html` noting that normalizing Maximin by $C_s^*$ instead of $W_s$ yields $z = 1 - r$, which is algebraically dual to Relative Minimax Regret.
  - Implemented strict operational trigger semantics via `buildAlphaReliableUncertaintySet` ($\alpha = 0.85$): when $P(\text{normal}) \ge 0.85$ (combined flood risk $\le 15\%$) and 100-yr stress is OFF, Agap enters `"normal_hq"` mode (**Remain at Normal / HQ Operations** at Malolos HQ). Whenever mobilization triggers, `solveRobustMclp` enforces a flood-only active set $S \subseteq \{\text{yr5}, \text{yr25}, \text{yr100}\}$.
- **Before vs. After Behavior:**
  - *Before:* Borderline rain mixed `normal` + `yr5`, inflating regret by 6.4x toward dry upland populations.
  - *After:* Dry rain recommends staying at Malolos HQ (`normal_hq`); borderline rain `[50, 45, 35, 110]` triggers `pre_position` strictly over `S = {yr5}` with **0 upland hubs selected**.

---

### LR-002: Replacing `eps = 1e-3` Tie-Breaker with Exact 2-Step Lexicographic Solve
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/robustMclp.ts` (lines 283, 315-324), `docs/guides/agap_math_guide.html` (lines 436-448).
  - Single-pass objective `Minimize r - 0.001 * E[C]` (and `Maximize z + 0.001 * E[C]`) with demand scaled in thousands.
- **Mathematical Root Cause:**
  - Because $E[C(x)]$ in thousands ranged from `500` to `3,700`, the secondary term $0.001 \cdot E[C]$ reached `0.5` to `3.7` thousand (`500` to `3,700` exposed residents), large enough to override true primary regret optimality.
- **Exact Fix Implemented:**
  - Removed `tieBreakEps` entirely.
  - Implemented an exact **two-step lexicographic solve** in `buildMultiScenarioLp` + `solveRobustMclp`:
    - **Pass 2a (`lexicographicPass: 1`):** Pure primary solve (`Minimize r` for Relative Minimax Regret, or `Maximize z` for Relative Maximin) yielding exact $r^*$ or $z^*$.
    - **Pass 2b (`lexicographicPass: 2`):** `Maximize` $\sum_{s \in S} \hat{\pi}_s \sum_i (w_{i,s}/1000) y_{i,s}$ subject to identical constraints plus `0 <= r <= min(1, r* + 1e-6)` (or `max(0, z* - 1e-6) <= z <= 1`).
  - Updated `runGreedyHeuristic` to compare primary vs. secondary criteria lexicographically (tolerance `1e-9`) instead of adding `1e-3 * expectedCov`.
- **Before vs. After Behavior:**
  - *Before:* Solver could accept strictly worse max regret in exchange for higher expected coverage.
  - *After:* Across all 24 parameter-sweep runs, the returned plan strictly matches the pure Pass-1 optimum within solver tolerance (`< 1e-5`).

---

### LR-003: Eligible Hub Sets (`J_dry(s)` vs. `J_S`) and Deterministic Baseline Foresight Leak
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/robustMclp.ts` (lines 539-572, 643), `docs/guides/agap_math_guide.html` (lines 435, 474).
  - Stage 1 ideals $C_s^*$ and `deterministicHubIds` were both solved over `eligibleHubIds` ($J_S$), contradicting Model D (`agap_math_guide.html` line 474).
- **Mathematical / Operational Root Cause:**
  - Computing `deterministicHubIds` over $J_S$ secretly gave the single-scenario Deterministic baseline cross-scenario foresight of which hubs flood under worse scenarios (hiding real hub-inundation failure on `hub_calumpit`, `hub_paombong`, and `hub_bulakan`).
  - Computing $C_s^*$ over $J_S$ made $C_{\text{5yr}}^*$ mutate whenever the user toggled `100-yr` on/off.
- **Exact Fix Implemented:**
  - Precomputed `dryHubsByScenario[s]` = $J_{\text{dry}}(s)$ for every $s \in \Omega$.
  - Solved every Stage-1 clairvoyant ideal $C_s^*(J_{\text{dry}}(s))$ and the standalone Deterministic MCLP baseline over $J_{\text{dry}}(s)$ and $J_{\text{dry}}(s^*)$ respectively.
  - Kept Robust Stage 2 strictly constrained to jointly dry hubs $J_S = \bigcap_{s \in S} J_{\text{dry}}(s)$.
  - Updated `agap_math_guide.html` Model A and Model D to explicitly document that $C_s^*(J_{\text{dry}}(s)) - C(x, s)$ captures both spatial and hub-safety opportunity costs.
- **Before vs. After Behavior:**
  - *Before:* Toggling `100-yr` changed $C_{\text{5yr}}^*$; Deterministic baseline never picked `yr5`-only dry hubs.
  - *After:* $C_{\text{5yr}}^* = 338{,}500$ and $C_{\text{25yr}}^* = 805{,}600$ remain strictly invariant under the `100-yr` toggle. Deterministic MCLP (`yr5`) selects `hub_calumpit` and `hub_bulakan` (which flood in `yr25`), exposing a realistic **24.55%** max relative regret vs. **7.18%** for Exact Relative Minimax Regret.

---

### LR-004: Independent Warm-Started Runtime Benchmarking
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/robustMclp.ts` (lines 519-641, 757), `agap-web/src/components/AgapDashboard.tsx` (lines 499-505, 778).
  - Deterministic runtime was hardcoded as `Math.max(1, Math.round(solveTimeMs / 4))`, and `solveTimeMs` bundled WASM download + 4 Dijkstra matrices + 4 Stage-1 solves + Stage-2 solve, while `greedyTimeMs` excluded all prep.
- **Root Cause:**
  - Apples-to-oranges measurement window and fabricated baseline runtime invalidated SOP #3(b) computational comparisons.
- **Exact Fix Implemented:**
  - Warm-loaded HiGHS WASM *before* starting any solver timer.
  - Added `TimingBreakdownMs` with independent `performance.now()` measurements (0.01 ms resolution): `matrixPrepMs`, `stage1IdealMs` (charging ONLY active flood scenarios $s \in S$), `stage2Pass1Ms`, `stage2Pass2Ms`, `stage2TotalMs`, standalone `deterministicMs`, and `greedyMs`.
  - Charged `stage1IdealMs + stage2TotalMs` to `exact_selected` when `mode === "minimax_regret"`, and `stage2TotalMs` for `robust_maximin` / `expected_coverage`.
  - Displayed Pass-1/Pass-2 and Matrix/Stage-1 timing breakdowns directly in `AgapDashboard.tsx`.

---

### LR-005: Theorem 2 Continuous Relaxation & Binary Min-Heap Dijkstra
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/robustMclp.ts` (lines 232, 308), `agap-web/src/lib/routing.ts` (lines 102-110).
  - `yVar` was pushed into the `Binary` LP section, contradicting Theorem 2, and `runDijkstra` scanned all vertices in $O(|V|^2)$ time.
- **Root Cause:**
  - Benign at 72 prototype clusters / 96 nodes, but at Phase 2 Bulacan scale (569 barangays x 3-4 scenarios = ~2,300 variables; ~18,000+ OSM nodes), binary $y_{i,s}$ bloats branch-and-bound and $O(|V|^2)$ Dijkstra stalls client-side routing.
- **Exact Fix Implemented:**
  - Moved all $y_{i,s}$ variables in `buildSingleScenarioLp` and `buildMultiScenarioLp` to `Bounds` (`0 <= y_... <= 1`), leaving ONLY hub variables $x_j$ in `Binary`, and exposed `LpDiagnostics` (`binaryHubVarCount`, `continuousCoverageVarCount`, `constraintCount`) in the dashboard.
  - Implemented a zero-dependency `MinHeap` priority queue in `routing.ts`, upgrading `runDijkstra` to $O((|V| + |E|)\log|V|)$.

---

### LR-006: Formal Alpha-Reliable ML-to-OR Scenario Bridge
- **Original Problem & Affected Files:**
  - `agap-web/src/components/AgapDashboard.tsx` (lines 83-91), `docs/guides/agap_plain_english_guide.html` (lines 510-512), `docs/guides/agap_math_guide.html` (line 249), `docs/chapter1_sop.md` (lines 34-37).
  - Cutoff $\tau$ drifted between `0.12` (dashboard), `0.15` (plain-English guide), and undefined (math guide), while toggling `100-yr` injected an arbitrary `0.10` probability mass.
- **Exact Fix Implemented:**
  - Standardized across all code and documentation on the **alpha-reliable uncertainty set** (`ALPHA_RELIABLE_TARGET = 0.85`, Daskin, Hesse, & ReVelle, 1997) in `buildAlphaReliableUncertaintySet`.
  - Kept `scenarioProbabilities.yr100 = 0` so toggling `100-yr` adds a hard stress constraint to $S$ without distorting normalized ML weights over `{yr5, yr25}` (falling back to uniform weight `1.0` only when $S = \{\text{yr100}\}$ alone).
  - Documented the planned Chapter 4 end-to-end decision evaluation (feeding out-of-sample ML vs. PAGASA predictions into Robust MCLP and measuring realized storm coverage/regret).

---

### LR-007: Repo-Wide Document Synchronization & Drift Removal
- **Original Problem & Affected Files:**
  - `PROJECT_NOTES.md` (lines 41-44, 113), `docs/chapter1_sop.md` (line 28), `letters/pdrrmo-data-request.tex` (lines 24-26), `agap-web/src/lib/robustMclp.ts` (lines 19-23), `docs/guides/agap_plain_english_guide.html` (line 403), `agap-web/src/app/layout.tsx` (line 6).
- **Exact Fix Implemented:**
  - Updated `PROJECT_NOTES.md` Section 2 to match Decision Log and code (GloFAS river discharge, event-block CV, flood-exposed demand, Relative Minimax Regret & Relative Maximin, exact 2-step lexicographic HiGHS, Theorem 2, binary min-heap Dijkstra).
  - Explicitly declared formal planner usability surveys **out of scope** (aligned with SOP #4) in `PROJECT_NOTES.md`, `docs/chapter1_sop.md`, and `agap_plain_english_guide.html`.
  - Fixed the stale comment in `robustMclp.ts` (`0.10` -> `0.0`).
  - Restored the full locked official thesis title and Open-Meteo/GloFAS mention in `letters/pdrrmo-data-request.tex`.
  - Replaced remaining em dashes (`layout.tsx`, `AgapDashboard.tsx`) with plain ASCII hyphens per `AGENTS.md` rule 5.

---

### LR-008: PAGASA Rainfall Baseline Naming & Unified Thresholds
- **Original Problem & Affected Files:**
  - `agap-web/src/lib/mlPredictor.ts` (lines 85-99), `docs/guides/agap_plain_english_guide.html` (line 513), `PROJECT_NOTES.md` (line 43).
  - Custom 24h/72h cutoffs (`45 / 110 / 180 mm` in code; `45 / 100 / 180 mm` in guide) were called "PAGASA Rainfall Advisory" without distinguishing PAGASA's real-time 1h/3h HRWS from 24-hour Weather Advisory categories.
- **Exact Fix Implemented:**
  - Exported `PAGASA_24H_ADVISORY_THRESHOLDS = { yellowMinMm: 50, orangeMinMm: 100, redMinMm: 200 }` matching official PAGASA 24-Hour Weather Advisory categories (Yellow 50-100 mm, Orange 100-200 mm, Red >200 mm).
  - Renamed the baseline honestly everywhere as the **24-Hour Cumulative Rainfall Threshold Baseline (PAGASA Weather Advisory: 50/100/200 mm)**, explicitly contrasting it with real-time 1h/3h PAGASA HRWS (7.5-15 / 15-30 / >30 mm/hr) and documenting the Phase 2 option to benchmark 1h/3h HRWS if hourly rainfall is extracted.

---

### LR-009 & LR-010: Phase 2 Physical Labeling Rubric & Hindcast vs. Forecast Framing
- **Original Problem & Affected Files:**
  - `PROJECT_NOTES.md` (lines 88-89), `docs/guides/agap_plain_english_guide.html` (lines 385-386), `docs/chapter1_sop.md` (line 37).
- **Exact Fix Implemented:**
  - **LR-009 (Physical Flood-Tier Rubric):** Specified an auditable labeling rubric based strictly on observed NDRRMC/Bulacan PDRRMO flood sitreps: `Class 0` = 0 flooded LGUs; `Class 1 (5-yr proxy)` = localized flooding in 1-5 lowland LGUs; `Class 2 (25-yr proxy)` = widespread flooding in >=6 LGUs, >0.5 m flood depth, or impassable national roads. Explicitly excluded precautionary DepEd/LGU/BulSU class suspensions.
  - **LR-010 (Hindcast vs. Forecast Boundary):** Explicitly framed ERA5 + GloFAS as a **hindcast / perfect-prognosis evaluation**, paired with an out-of-time operational test using Open-Meteo Historical Forecast archives (2022-2026) if available and a +/-20% rainfall forecast-error sensitivity check.

---

### LR-011 & LR-012: Math Guide Precision, References & Toy Game Fix
- **Original Problem & Affected Files:**
  - `docs/guides/agap_math_guide.html`, `references/anchor_literature.md`, `docs/guides/agap_plain_english_guide.html` (lines 292-313, 537-640).
- **Exact Fix Implemented:**
  - **LR-011 (`agap_math_guide.html` & `anchor_literature.md`):**
    - Clarified Eq. (5) Hessian identifiability (`scikit-learn` leaves intercepts $\beta_{c,0}$ unpenalized; strict convexity holds on slope matrix $\mathbf{B}$ and on $(\mathbf{B}, \boldsymbol{\beta}_0)$ under an identifiability constraint such as $\sum_c \beta_{c,0} = 0$).
    - Updated Definitions 1-3 to directed arcs $G_s(v) = (V, A_s(v), w_s(\cdot; v))$, defined $J_{\text{dry}}(s)$ and $J_S$ before Definition 3, and framed the `0.55` speed multiplier as a local Project NOAH Low (`< 0.5 m`) discretization of Green et al.'s (2017) vehicle depth-cutoff principles pending full PDF verification.
    - Refined Theorem 3 to note Relative Minimax Regret minimizes regret (equivalently maximizing $-R_{\max}(A)$, which is neither non-negative nor submodular) and cited **Krause et al. (2008, JMLR)**.
    - Added **Nemhauser, Wolsey, & Fisher (1978)**, **Krause et al. (2008)**, and full authors for **Daskin, Hesse, & ReVelle (1997)** in `references/anchor_literature.md`, clearly tagging remaining entries pending PDF check.
  - **LR-012 (`agap_plain_english_guide.html` Toy Game):**
    - Rebuilt `TOY_HUBS` and `TOY_DEMAND` (`C_5* = 240k`, `C_25* = 350k`) so all presets are strictly distinct and mathematically exact:
      - `hq` (`["malolos"]`): 5-yr `160k` (33.3% reg), 25-yr `110k` (68.6% reg) -> Max Rel Regret = **68.6%**.
      - `only5` (`["malolos", "bocaue"]`): 5-yr `240k` (**0.0% reg**), 25-yr `110k` (68.6% reg, Bocaue Lowland flooded!) -> Max Rel Regret = **68.6%**.
      - `only25` (`["guiguinto", "baliwag"]`): 5-yr `110k` (54.2% reg), 25-yr `350k` (**0.0% reg**) -> Max Rel Regret = **54.2%**.
      - `robust` (`["malolos", "guiguinto"]`): 5-yr `210k` (12.5% reg), 25-yr `250k` (28.6% reg) -> Max Rel Regret = **28.6%** (unique global optimum).
    - Replaced misleading `west.exp25 = 0` with `exp25: 140, isolated25: true`, explicitly displaying Hagonoy/Calumpit as **Road-Isolated (Boat Rescue)** in 25-yr.

---

## Section 3: Full Fixed Code Reference

### 1. `agap-web/src/types/agap.ts`
- Added `OperationalMode = "normal_hq" | "pre_position"` and `AlphaReliableSelection` interface capturing `alpha`, `rawAlphaSet`, `activeFloodScenarios`, `operationalMode`, `combinedFloodProb`, `modalFloodScenario`, and `scenarioProbabilities`.
- Extended `MlPredictionResult.pagasaBaseline` with `ruleLabel: string`.
- Added `TimingBreakdownMs` (`matrixPrepMs`, `stage1IdealMs`, `stage2Pass1Ms`, `stage2Pass2Ms`, `stage2TotalMs`, `deterministicMs`, `greedyMs`) and `LpDiagnostics` (`binaryHubVarCount`, `continuousCoverageVarCount`, `constraintCount`, `lexicographicPass1Optimum`).
- Extended `OptimizationResult` with `operationalMode`, `operationalAdvisory`, `timingBreakdown`, `lpDiagnostics`, and `deterministicScenario`.

### 2. `agap-web/src/lib/mlPredictor.ts`
- Exported `ALPHA_RELIABLE_TARGET = 0.85` and `PAGASA_24H_ADVISORY_THRESHOLDS = { yellowMinMm: 50, orangeMinMm: 100, redMinMm: 200 }`.
- Updated `predictFloodScenario`: computes exact standardized Softmax logits and applies the official 24-hour PAGASA Weather Advisory cutoffs (`>= 200 mm` -> Red / `yr25`, `>= 100 mm` -> Orange / `yr5`, `>= 50 mm` -> Yellow / `yr5`, else None / `normal`).
- Added `buildAlphaReliableUncertaintySet(mlPrediction, include100yrStress, alpha = 0.85)`:
  1. Sorts `["normal", "yr5", "yr25"]` by descending probability (breaking ties conservatively toward higher flood severity).
  2. Accumulates the smallest prefix `rawAlphaSet` reaching cumulative probability `>= alpha`.
  3. Filters to flood tiers `{yr5, yr25}` and appends `yr100` if `include100yrStress` is true.
  4. Sets `operationalMode = "normal_hq"` when no flood scenario is active (`P(normal) >= 0.85` and 100-yr OFF), or `"pre_position"` otherwise.
  5. Selects `modalFloodScenario` among active flood scenarios for Deterministic Model D and keeps `scenarioProbabilities.yr100 = 0`.

### 3. `agap-web/src/lib/routing.ts`
- Added a self-contained `MinHeap` class (`push`, `pop`, `bubbleUp`, `sinkDown`) operating in $O(\log |V|)$ per operation.
- Rewrote `runDijkstra(startNodeId, adj)` to extract the minimum-distance frontier vertex via `MinHeap` instead of iterating over all `dist.entries()`, achieving $O((|V| + |E|)\log|V|)$ complexity with identical exact shortest-path outputs.

### 4. `agap-web/src/lib/robustMclp.ts`
- **`FLOOD_EXPOSURE_FACTOR` comment:** Corrected to match code (`0: 0.0`, `1: 0.3`, `2: 0.7`, `3: 1.0`).
- **`buildSingleScenarioLp` (exported):** Builds deterministic single-scenario MCLP over `dryHubIds` ($J_{\text{dry}}(s)$). Places ONLY `x0..x{J-1}` under `Binary` and declares `0 <= y_bIdx <= 1` under `Bounds` (Theorem 2). Returns `{ lp, hubVarMap, binaryHubVarCount, continuousCoverageVarCount, constraintCount }`.
- **`buildMultiScenarioLp` (exported):** Supports both `lexicographicPass: 1` and `lexicographicPass: 2` over jointly dry hubs $J_S$:
  - `minimax_regret` Pass 1: `Minimize r`, bounds `0 <= r <= 1`, constraints `reg_s: r + sum_i (wRaw / idealS) y_{s,i} >= 1`.
  - `minimax_regret` Pass 2: `Maximize E[C(x)]`, bounds `0 <= r <= min(1, r* + 1e-6)`, identical regret and coverage constraints.
  - `robust_maximin` Pass 1: `Maximize z`, bounds `0 <= z <= 1`, constraints `rob_s: z - sum_i (wRaw / totalS) y_{s,i} <= 0`.
  - `robust_maximin` Pass 2: `Maximize E[C(x)]`, bounds `max(0, z* - 1e-6) <= z <= 1`, identical coverage-floor constraints.
  - `expected_coverage`: Single pass maximizing `sum_s normWeights[s] * (wRaw / 1000) y_{s,i}`.
  - Places ONLY hub variables `x_j` under `Binary` and `0 <= y_{s,i} <= 1` under `Bounds`.
- **`runGreedyHeuristic`:** Uses normalized relative regret / relative worst-case coverage as primary score with strict lexicographic tie-breaking (`1e-9` tolerance) on expected coverage.
- **`solveRobustMclp`:**
  - Accepts optional `operationalMode` and `highsInstance` (allowing Node.js WASM verification without browser DOM).
  - Times `matrixPrepMs` independently across all 4 scenarios.
  - Pre-warms HiGHS WASM before any solver timer starts.
  - Computes clairvoyant ideals $C_s^*(J_{\text{dry}}(s))$ over $J_{\text{dry}}(s)$, charging only active flood scenarios to `stage1IdealMs`.
  - Returns clean `normal_hq` standby result (`hub_malolos`) when `operationalMode === "normal_hq"`, never running flood MILP over dry-day raw population.
  - Runs exact 2-step lexicographic HiGHS solve (`stage2Pass1Ms`, `stage2Pass2Ms`), an independently timed standalone Deterministic MCLP solve over $J_{\text{dry}}(s^*)$ (`deterministicMs`), and an independently timed Greedy run (`greedyMs`).

### 5. `agap-web/src/components/AgapDashboard.tsx` & `agap-web/next.config.ts` & `agap-web/src/app/layout.tsx`
- Wired `AgapDashboard.tsx` to `buildAlphaReliableUncertaintySet` (`ALPHA_RELIABLE_TARGET = 0.85`), removing ad-hoc `>= 0.12` and `yr100: 0.1`.
- Added an explicit operational trigger banner distinguishing `"Standby Trigger: Remain at Normal / HQ Operations"` from `"Mobilization Triggered: Pre-Positioning Active"`.
- Updated ML baseline label to `"24h PAGASA Advisory Baseline"` and MILP criterion options to `"Relative Minimax Regret (Default, 2-Step Lexicographic)"` and `"Relative Maximin (Worst-Case Exposed Coverage %)"`.
- Expanded Solver Diagnostics to show Pass-1/Pass-2 runtimes, Matrix/Stage-1 timings, and Theorem 2 binary vs. continuous variable counts.
- Added `turbopack: {}` in `agap-web/next.config.ts` so `npm run build` succeeds cleanly under Next.js 16 default Turbopack as well as `--webpack`.
- Removed em dashes from `layout.tsx` and `AgapDashboard.tsx`.

### 6. Interactive Guides (`docs/guides/agap_math_guide.html` & `docs/guides/agap_plain_english_guide.html`)
- Updated `agap_math_guide.html` Tabs 1-6 (directed arcs, $J_{\text{dry}}(s)$ vs. $J_S$, Eq. 5 intercept identifiability, Eq. 6 alpha-reliable bridge, Relative Minimax Regret & Relative Maximin 2-step lexicographic MILPs, Duality Remark, Theorem 1-3 updates with Krause et al. 2008, and Tab 5 relative regret percentages).
- Updated `agap_plain_english_guide.html` Tabs 2, 3, 5, and 6 (alpha-reliable `0.85` demo logic, `50/100/200 mm` 24h PAGASA Advisory thresholds, fixed 3-way trade-off Bulacan toy map with boat-rescue isolation flag, Phase 2 physical sitrep rubric & hindcast/forecast note, usability out-of-scope note, and updated Oral Defense Q&A).

---

## Section 4: Verification & Closure Check Results

All verification checks were executed on **30 November 2026** inside `agap-web/` (Node `v26.13.1`, TypeScript `5.7.2`, Next.js `16.4.6`, HiGHS `1.8.0`).

### 1. Build & Typecheck Verification
- **`npx tsc --noEmit`**: **PASS** (0 errors).
- **`npm run build` (Next.js 16.4.6 Turbopack static export)**: **PASS** (compiled in 2.3s, TypeScript finished in 1.46s, static pages generated `3/3`).
- **`npx next build --webpack`**: **PASS** (compiled in 3.7s, static pages generated `3/3`).

### 2. Automated HiGHS-WASM Mathematical & Algorithmic Verification Suite

| Check | Closure Criterion Tested | Observed Exact Result | Status |
|---|---|---|---|
| **LR-005 (Dijkstra)** | Binary Min-Heap Dijkstra vs. reference $O(|V|^2)$ naive Dijkstra across 4 scenarios x 2 vehicle classes | `13,824` `(hub, barangay)` pairs checked; **`maxDiff = 0`**; sample route `hub_guiguinto -> b_cal_1` (`yr5`, truck) = `41.2 min` | **PASS** |
| **LR-001 / LR-006 (Dry Preset)** | `[12, 10, 8, 28]` mm triggers Normal/HQ Standby | `operationalMode = "normal_hq"`, `selectedHubIds = ["hub_malolos"]`, advisory = `"Remain at Normal / HQ Operations..."` | **PASS** |
| **LR-001 (Borderline Rain)** | `[50, 45, 35, 110]` mm excludes dry upland SJDM & `normal` from flood MILP | `P(normal)=0.6818`, `P(yr5)=0.2779`, `P(yr25)=0.0404`; `rawAlpha=["normal","yr5"]`; `activeFlood=["yr5"]`; hubs = `[hub_malolos, hub_calumpit, hub_bulakan, hub_meycauayan, hub_plaridel, hub_sanmiguel]`; **`uplandCount = 0`** | **PASS** |
| **LR-001 (Habagat Preset)** | `[85, 72, 58, 185]` mm multi-scenario Relative Minimax Regret & Relative Maximin | `activeFlood=["yr5","yr25"]`; Relative Minimax Regret: `maxRelRegret = 7.18%`, `worstCov = 53.84%`, hubs = `[hub_malolos, hub_balagtas, hub_meycauayan, hub_pulilan, hub_bustos, hub_sanmiguel]` (0 SJDM); Relative Maximin: `worstCov = 53.84%`, `maxRelRegret = 7.18%` | **PASS** |
| **LR-008 (24h PAGASA Advisory)** | Official 24h Weather Advisory cutoffs `50 / 100 / 200 mm` | `49 mm -> None`, `50 mm -> Yellow`, `100 mm -> Orange`, `200 mm -> Red` | **PASS** |
| **LR-002 (Lexicographic Sweep)** | 2 modes (`minimax_regret`, `robust_maximin`) x 4 fleet sizes `{3, 5, 6, 8}` x 3 thresholds `{15, 20, 30}` = **24 solves** | **24 / 24 solves** matched pure Pass-1 optimum (`r*` or `z*`) within `1e-5` (tolerance `1e-6`) | **PASS** |
| **LR-003 ($C_s^*$ Invariance)** | Toggling `include100yrStress` OFF vs. ON on Habagat | `C_5yr* = 338,500` (OFF) vs. `338,500` (ON); `C_25yr* = 805,600` (OFF) vs. `805,600` (ON); `scenarioProbabilities.yr100 = 0` | **PASS** |
| **LR-003 (Deterministic $J_{\text{dry}}$)** | Deterministic (`yr5`) optimizes over $J_{\text{dry}}(\text{yr5})$ without 25-yr foresight | Deterministic picks `yr5`-only dry hubs `[hub_calumpit, hub_bulakan]` (flooded in `yr25`), yielding **`24.55%`** max relative regret vs. **`7.18%`** for Exact Relative Minimax Regret (**17.37 pp** Value of Robustness) | **PASS** |
| **LR-004 (Independent Timers)** | Independent warm-started timers, no `solveTimeMs / 4` | `matrixPrepMs = 2.43 ms`, `stage1IdealMs = 16.35 ms`, `stage2Pass1Ms = 7.12 ms`, `stage2Pass2Ms = 3.00 ms` (`stage2TotalMs = 10.12 ms`), `deterministicMs = 6.17 ms`, `greedyMs = 6.22 ms`; benchmark table: `exact_selected = 26.47 ms`, `greedy = 6.22 ms`, `deterministic_ml = 6.17 ms`, `malolos_hq = 0 ms` | **PASS** |
| **LR-005 (Theorem 2 LP Check)** | Inspect generated LP strings: `Binary` contains ONLY `x_j`; `Bounds` has `0 <= y_... <= 1` | `SingleScenario`: **22 binary `x_j`**, 24 continuous `y`, 25 constraints; `MultiScenario-Pass1`: **19 binary `x_j`**, 66 continuous `y`, 69 constraints (0 non-`x` binaries) | **PASS** |

### 3. Repo-Wide Consistency Grep Check (`LR-007`)
Scanned `PROJECT_NOTES.md`, `docs/chapter1_sop.md`, `docs/guides/*.html`, `references/*.md`, `letters/*.tex`, and `agap-web/src/**/*.{ts,tsx}`:
- **`0.12`**: 0 occurrences in logic/docs (only `fill-opacity="0.12"` in SVG styling).
- **`0.15`**: Every occurrence strictly refers to `1 - alpha = 0.15` (unified alpha-reliable trigger).
- **`usability`**: Every occurrence explicitly marks formal planner usability surveys as **out of scope**.
- **`GloFAS`**: Consistently present across `PROJECT_NOTES.md`, `docs/chapter1_sop.md`, `docs/guides/agap_plain_english_guide.html`, and `letters/pdrrmo-data-request.tex`.
- **`Maximin`**: Consistently framed as Relative Maximin with duality remark and Theorem 1 across all files.
- **Em dashes (Unicode U+2014)**: **0 occurrences** across all code and documentation files.
