# Agap - Thesis Master Notes (Thesis I & II)

*Living project log and single source of truth. Created: 29 Nov 2026. Last updated: 30 Nov 2026.*

---

## 1. Course, Team & Constraints

- **Course:** MAT 399c Thesis I (continuing into Thesis II), Bulacan State University (BulSU Main, Malolos), BS Mathematics with Specialization in Computer Science (BSM-CS 3A)
- **GitHub Repository:** `https://github.com/SeanXxotick/agap-thesis`
- **Partner Office:** Bulacan PDRRMO (Head: Manuel M. Lukban Jr., Capitol Compound, Malolos)
- **Thesis Instructor:** Evelyn R. Camara, Ph.D.
- **Thesis Adviser:** Not yet assigned (strong BS Math CS fits from library scan: Dr. Valentine Blez L. Lampayan, Arcel F. Galvez, Aarhus M. Dela Cruz)
- **Group 5 Members:**
  - Dela Cruz, Sean Arkin C. (Leader) - ML, predictive modeling
  - Almoguez, Romar S. - ML, optimization, disaster management
  - Fajardo, Osyris Benedict P. - Optimization
  - Hornales, Jian Kyle C. - ML, optimization
- **Hard requirement:** Must include a **working software system** where the ML + optimization math runs inside the system. Pure analysis or pure math is not sufficient.
- **Schedule constraints (Sean):**
  - Actuarial Exam P in January 2027
  - Planned internship: April to June 2027 (avoid heavy fieldwork or site visits during this window)
- **Working principles:**
  - **Feasible and smooth first:** We are NOT trying to over-engineer or win "most complex thesis in the batch." Prioritize clean, reliable, easy-to-defend math and code that still delivers real value to Bulacan PDRRMO and the community.
  - Open-data first, software-centered, and manageable around Sean's Exam P (Jan 2027) and internship (Apr-Jun 2027).

---

## 2. Official Title & Scope (Province-Wide Bulacan)

### Locked Title
> **Agap: A Web-Based Decision Support System for Flood-Scenario Pre-Positioning and Routing of Rescue Vehicles in Bulacan Province Using Rainfall-Driven Flood Scenario Prediction and Robust Maximal Covering Location Optimization**

- **Name rationale:** *Agap* (Tagalog root of *maagap* / *agapan*) means acting ahead of time before a crisis worsens. Verified zero title collisions across all 79 sheets (10,360+ titles) in the BulSU thesis catalog on 29 Nov 2026 (replacing earlier working name *Sagip*, which collided with 2023 BSIT `IT-0643`).
- **Optional back-pocket expansion (not in title):** *Anticipatory Geospatial Allocation Platform* (available if asked by panel or for app header tagline).

### Core Problem
During monsoon and typhoon flooding in Bulacan, flooded roads cut off or delay rescue vehicles dispatched from their usual central base(s). Agap recommends **where rescue vehicles should wait (pre-position) before a storm hits** so the maximum number of residents across Bulacan can still be reached within a target response time even under severe flooding.

### Three Technical Components
1. **Flood Scenario Prediction (ML) & Alpha-Reliable Bridge:** Uses rainfall accumulations (24h across representative Bulacan points + 72h basin accumulation) and upstream **GloFAS river-discharge features** to predict **3 physical flood tiers** (Class 0: Normal / No significant flood; Class 1: Localized/Moderate mapped to NOAH 5-yr; Class 2: Widespread/Severe mapped to NOAH 25-yr) and their probabilities using `scikit-learn` (Multinomial Logistic Regression + Random Forest comparison) evaluated under **event-block cross-validation**.
   - **Alpha-reliable scenario set ($\alpha = 0.85$, Daskin, Hesse, & ReVelle, 1997):** Selects the smallest prefix of ML classes reaching cumulative probability $\ge 0.85$. If Normal alone reaches $\ge 0.85$ (combined flood risk $\le 15\%$) and 100-yr stress is OFF, Agap recommends **Remain at Normal / HQ Operations** (never mixing 3.7M dry-day raw population into flood MILP). Otherwise, mobilization triggers strictly over active flood scenarios $S \subseteq \{\text{5yr}, \text{25yr}, \text{100yr}\}$.
   - **100-year stress test:** Manual worst-case stress constraint toggled in Robust MCLP and dashboard with ML probability 0 (avoiding arbitrary distortion of trained ML probabilities).
   - **Fallback / baseline:** **24-Hour Cumulative Rainfall Threshold Baseline calibrated to official PAGASA 24-Hour Weather Advisory categories** (Yellow: 50-100 mm, Orange: 100-200 mm, Red: >200 mm; distinct from real-time 1h/3h PAGASA HRWS intensity warnings of 7.5-15 / 15-30 / >30 mm/hr, which Phase 2 can also benchmark if hourly rainfall series are extracted). Also evaluated end-to-end by feeding out-of-sample predictions into Robust MCLP.
2. **Pre-Positioning Optimization (Relative Minimax Regret & Relative Maximin MCLP):** Weighted by **flood-exposed barangay population** $w_{i,s}$ (never raw total population), solves **Relative Minimax Regret MCLP** (primary: $r \ge (C_s^* - C(x,s))/C_s^*$) and **Relative Maximin MCLP** (worst-case exposed coverage fraction: $z \le C(x,s)/W_s$, noting that normalizing Maximin by $C_s^*$ is algebraically dual to Relative Minimax Regret) via an **exact 2-step lexicographic HiGHS MILP** (Pass 2a finds exact $r^*$ or $z^*$; Pass 2b maximizes ML-expected exposed coverage subject to $r \le r^* + 10^{-6}$ or $z \ge z^* - 10^{-6}$, implementing Theorem 2 verbatim with binary $x_j$ and continuous $0 \le y_{i,s} \le 1$). Single-scenario clairvoyant ideals $C_s^*(J_{\text{dry}}(s))$ and the Deterministic MCLP baseline optimize over $J_{\text{dry}}(s)$ (capturing realistic hub-inundation risk), while Robust Stage 2 restricts staging to jointly dry hubs $J_S$. Benchmarked against Expected Coverage, Myopic Greedy, Deterministic, and Malolos HQ using warm-started independent timers.
3. **Flood-Aware Advisory Routing:** Computes exact shortest passable road paths via **binary min-heap Dijkstra** ($O((|V|+|E|)\log|V|)$) on directed Bulacan OpenStreetMap (OSM) road networks (bidirectional corridors in Phase 1 prototype) using a local Project NOAH discretization of Green et al. (2017) vehicle depth-cutoff principles (keeping `bridge=yes` / elevated viaducts passable; NOAH Low `< 0.5 m` slows high-clearance trucks to 55% speed proxy and blocks standard ambulances; NOAH Medium/High `> 0.5 m` removed) and explicitly flags road-isolated barangays for water/amphibious rescue.

### Fixed Scope Guardrails (Do Not Break)
- **Bulacan Province (24 LGUs: 4 cities, 20 municipalities; ~569 barangays)**, per Thesis Instructor's directive on 29 Nov 2026.
- **Single partner office:** Bulacan Provincial DRRMO (PDRRMO, Capitol Compound, Malolos). Do not make the thesis depend on data from all 24 separate municipal offices.
- **Pre-storm pre-positioning only, NOT live dispatch.** Live dispatch remains with human dispatchers; routes are advisory. Avoids safety/liability issues.
- **Open-data first.** Does not depend on confidential emergency call logs (incident records are optional demand fine-tuning only).
- **Contribution is the location-routing decision under flood uncertainty**, not novel flood physics or pure flood forecasting.
- **Rescue vehicles only**, not evacuation shelters or relief-goods inventory (clear separation from BulSU `CO-302`, `IE-59`, `IE-161`).
- **Planner usability surveys are out of scope.** Aligned with SOP #4, evaluation focuses on coverage/accessibility trade-offs and computational runtime profiling rather than human-subjects usability testing (e.g., SUS/ISO 25010).

---

## 3. Software Architecture (Locked Plan)

- **Two-Stage Single-App Architecture (No separate live Python server, no Capacitor, no auth/DB bloat):**
  1. **Offline Python Data & Science Pipeline (`agap-pipeline/`):**
     - `geopandas`, `osmnx`, `networkx`: process Project NOAH `Bulacan.zip` + Bulacan OSM drive network + PSA census (~569 barangays) + ~24-40 elevated candidate standby hubs.
     - Precompute travel-time matrices $t_{ij}^{(s)}$ per flood scenario (Normal, 5-yr, 25-yr, 100-yr) and detect road-isolated barangays (flagged as water/amphibious rescue needed).
     - `scikit-learn`: train and cross-validate rainfall-to-flood classifiers; benchmark against PAGASA threshold rule.
     - Export clean static JSON/GeoJSON artifacts + trained ML weights into `agap-web/public/data/`.
  2. **Next.js PWA Web App (`agap-web/`):**
     - Next.js (App Router, static/client-side) + Tailwind CSS + pure `leaflet` wrapper (`BulacanMap.tsx`, OSM tiles, flood layers, standby pins, coverage circles, advisory routes).
     - **Live math inside the browser/PWA:**
       - Exact ML scenario probability scoring in TypeScript (matching exported `scikit-learn` weights).
       - Live Robust MCLP MILP solver via **`highs` (HiGHS compiled to WebAssembly)** solving in `< 1-2s`.
       - Live Dijkstra flood-aware advisory routing + Before vs. After coverage comparison against current PDRRMO base.
     - **PWA offline support:** Caches precomputed Bulacan scenarios so PDRRMO planners can still use the tool if internet drops during a storm.
     - **Capacitor skipped** (kept as future work only; responsive PWA already installs on desktop/tablet/mobile).

### Implementation Phases
- **Phase 1 (Prototype Now):** Build `agap-web/` with real Bulacan coordinates (24 LGU hubs + representative barangay clusters) and clearly labeled `[PROTOTYPE DATA]` flood zones/travel times + live HiGHS-WASM Robust MCLP + ML rainfall scorer + Leaflet map.
- **Phase 2 (Real Data Swap, Weeks 7-9):** Run offline Python pipeline on real NOAH `Bulacan.zip` + OSM + PSA + Open-Meteo rainfall + PDRRMO fleet inputs and drop outputs into `public/data/` (zero frontend rewrite).
- **Phase 3 (PWA & Evaluation, Thesis I-II):** Offline PWA caching, printable PDRRMO Pre-Storm Deployment Brief export, sensitivity & benchmark charts for Chapter 4.

---

## 4. Data Inventory & Status

| Data | Source | Granularity | Status | Notes |
|---|---|---|---|---|
| Flood hazard maps (5/25/100-yr) | Project NOAH (open, ODbL; mirror: `bettergovph/project-noah-hazard-maps`) | Province-wide (`Bulacan.zip`) | Not yet downloaded | Verify road-blockage separation across 5/25/100-yr early |
| Road network | OpenStreetMap (OSM via `osmnx` / Geofabrik) | Bulacan drive network | Not yet downloaded | Keep `bridge=yes` / elevated viaducts passable |
| Barangay population & boundaries | PSA Census + PSGC / GADM / HDX barangay boundaries | ~569 Bulacan barangays | Not yet downloaded | Check 2020/2024 PSA census availability |
| Historical & forecast rainfall + river discharge | Open-Meteo ERA5 (hindcast) + GloFAS + Historical Forecast (2022-2026) + PAGASA | 3-4 representative Bulacan points + upstream river basin | Not yet pulled | Frame ERA5+GloFAS explicitly as **hindcast / perfect-prognosis evaluation**; test out-of-time on Open-Meteo Historical Forecast (2022-2026) if coverage suffices + +/-20% rainfall forecast-error sensitivity check |
| Historical flood days (physical ground truth) | Bulacan PDRRMO bulletins & NDRRMC observed flood sitreps | Province-wide Bulacan storm events | Not yet compiled | **Auditable physical flood-tier rubric:** Class 0 = 0 flooded LGUs; Class 1 (5-yr proxy) = localized flooding in 1-5 lowland LGUs; Class 2 (25-yr proxy) = widespread flooding in >=6 LGUs, >0.5 m flood depth, or impassable national roads. **Explicitly exclude precautionary DepEd/LGU/BulSU class suspensions.** |
| Rescue vehicle count, types, bases, target response time | **Bulacan PDRRMO (request drafted)** | Provincial fleet | Drafted in `letters/pdrrmo-data-request.tex` | Fallback: sensitivity sweep $p = 3, 5, 8, 10$ from Capitol base |
| Emergency incident records | Bulacan PDRRMO (**optional**) | Municipal/barangay summary | Optional | Only for demand fine-tuning if shared |

---

## 5. BulSU Novelty & Anchor Literature

- **BulSU Library Audit (29 Nov 2026):** Saved in [bulsu_related_titles.md](references/bulsu_related_titles.md). Zero BulSU overlap on rescue vehicle pre-positioning across 10,360+ titles. Key local references: `CO-302` (Calumpit shelter location-allocation), `IE-152` (Hagonoy set-covering), `IE-59` (Malolos relief goods), `CSSP-PA-134` (2026 Bulacan provincial hotline wait-time perception), `IT-0325` (2018 Bulacan Rescue reporting app).
- **Peer-Reviewed Anchor Papers:** Saved in [anchor_literature.md](references/anchor_literature.md). Primary blueprint: **Yang et al. (2020, NHESS, Open Access)** `10.5194/nhess-20-181-2020` + **Green et al. (2017, NHESS, Open Access)** `10.5194/nhess-17-1-2017` + **Church & ReVelle (1974)** `10.1007/BF01942293` + robust minimax regret covering (`10.1016/S0966-8349(97)00008-9`, `10.1007/s10589-022-00391-x`).

---

## 6. Decision Log

| Date | Decision | Rationale |
|---|---|---|
| 26 Nov 2026 | Chose Topic 2 (rescue vehicle pre-positioning) from 3 proposed topics; dropped Lingap and ClassHub. | Fits group's ML + OR + disaster interest; open-data friendly; requires working software system. |
| 29 Nov 2026 | Rejected switching to **ReliefStock** (disaster relief supplies inventory). | Direct BulSU overlap (`IE-59`), heavy non-open agency data needs, no ML, high defense risk on assumed costs. |
| 29 Nov 2026 | Completed BulSU library spreadsheet audit (10,360+ titles). | Confirmed zero BulSU overlap on rescue vehicle pre-positioning; caught `IT-0643` ("Sagip") name collision. |
| 29 Nov 2026 | Expanded spatial scope from **Malolos City** to **Bulacan Province** per instructor directive. | Stronger MCLP impact; single partner office (Bulacan PDRRMO); NOAH maps are already provincial. |
| 29 Nov 2026 | Adopted peer-reviewed local adaptation strategy (Yang et al. 2020 + Green et al. 2017 + Church & ReVelle 1974). | Peer-reviewed equations and road flood-depth cutoffs make oral defense straightforward. |
| 29 Nov 2026 | Locked "Feasible and Smooth First" rule + **Next.js PWA + Leaflet + HiGHS-WASM (client-side) + Offline Python pipeline** (skip Capacitor). | Polished offline-capable web DSS with zero second server to deploy or maintain; easy Phase 1 prototype to Phase 2 real-data swap. |
| 29 Nov 2026 | Renamed thesis from *Sagip* to **Agap** (verified 0 collisions across all 79 BulSU sheets; no acronym in title). | Avoids `IT-0643` collision; *Agap* directly conveys proactive pre-storm positioning. |
| 29 Nov 2026 | Aligned Statement of the Problem (`docs/chapter1_sop.md`) with Prof. Camara's BS Math CS SOP guide. | Structured as General Problem + 4 Specific Problems progressing from formal graph/MILP modeling -> predictive/algorithmic integration -> empirical benchmarking (incl. exact MILP vs. greedy optimality gap & runtime, ML vs. PAGASA baseline) -> parametric coverage/accessibility sensitivity trade-offs in Agap PWA (formal planner usability surveys kept out of scope). |
| 29 Nov 2026 | Conducted 4-hole adversarial review and patched SOP directly in Google Doc (`SOP` tab `t.lfxg93n8x4p5`) and local `.docx`/`.md`. | Fixed: (1) added **minimax-regret** alongside worst-case coverage + deterministic MCLP baseline so nested NOAH maps do not collapse multi-scenario robustness; (2) changed demand weights to **flood-exposed barangay population** so dry upland SJDM does not absorb scarce flood trucks; (3) added **river-discharge** features (GloFAS) + **event-block cross-validation**; (4) logged GIS Phase 2 guardrails (GADM/WorldPop barangay fallback + minimum flooded length rule on primary highways to prevent false cuts at unmapped creek bridges). |
| 30 Nov 2026 | Initialized Git repo in `agap/` with `.gitignore`, `README.md`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, and `.cursor/rules/agap.mdc`. | Gives all 4 Group 5 members and their AI agents one live source of truth via GitHub instead of stale manual handoff docs. |
| 30 Nov 2026 | Exported standalone Plain-English and Technical Mathematics interactive HTML guides to `docs/guides/` (with `docs/index.html` redirect) for GitHub Pages. | Gives groupmates and readers a single shareable web link (`https://seanxxotick.github.io/agap-thesis/guides/`) that runs in any browser with zero local setup. |
| 30 Nov 2026 | Resolved all 12 internal review issues (`LR-001` to `LR-012`) across solver code, guides, SOP notes, references, and PDRRMO letter (`docs/BUGFIX_AND_CLEANUP_REPORT.md`). | Upgraded to Relative Minimax Regret & Relative Maximin with exact 2-step lexicographic HiGHS solve, alpha-reliable (0.85) flood-only mobilization trigger, J_dry(s) ideals & Deterministic baseline, Theorem 2 continuous y_{i,s}, binary min-heap Dijkstra, independent warm-started timers, unified 24h PAGASA Weather Advisory (50/100/200 mm) baseline, Phase 2 physical labeling rubric + hindcast/forecast framing, and fixed toy demo & references. |

---

## 7. Active Action Checklist

### Immediate
- [x] Rename project folder & notes to **Agap**
- [x] Draft concise **Bulacan PDRRMO** data request letter (`letters/pdrrmo-data-request.tex`)
- [x] Build **Phase 1 Next.js PWA prototype** (`agap-web/`) with utilitarian cartographic GIS workbench UI, flood-exposed demand weights, exact 2-stage Minimax Regret MILP (`HiGHS-WASM`), side-by-side Greedy & Deterministic baselines, and Dijkstra flood routing
- [x] Draft **Statement of the Problem (SOP)** due this week (`docs/chapter1_sop.md` & print-ready `docs/Agap_Statement_of_the_Problem.docx`)
- [ ] Review/finalize SOP with groupmates & submit to Prof. Camara this week
- [ ] Print 2 copies of `pdrrmo-data-request.tex` in TeXworks, get Prof. Camara's signature, and drop off on-site at Bulacan PDRRMO (Capitol Compound, Malolos)
- [ ] Pull `CO-302`, `IE-152`, and `CSSP-PA-134` at the BulSU Library; download Open Access PDFs of Yang et al. (2020) and Green et al. (2017)

### Early Technical Feasibility (Weeks 7-9)
- [ ] Download Project NOAH `Bulacan.zip` (5/25/100-yr) and verify distinct road blockages across scenarios
- [ ] Download Bulacan OSM drive network + PSA barangay populations (~569 barangays)
- [ ] Compile Bulacan flood/suspension event list and benchmark ML vs. PAGASA rainfall thresholds
- [ ] Run Phase 2 data swap into `agap-web/public/data/`

### Thesis I Deliverables
- [ ] Confirm revised Bulacan Province title and Gantt chart with Prof. Camara / assigned adviser
- [ ] Draft Chapters 1 to 3 and prepare for proposal defense
