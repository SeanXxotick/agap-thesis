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
1. **Flood Scenario Prediction (ML):** Uses forecasted rainfall (24h and 72h accumulated rainfall across 3-4 representative Bulacan points such as Malolos/Calumpit, Meycauayan/Marilao, Bustos/San Ildefonso, Norzagaray) to predict **3 well-populated flood tiers** (Class 0: Normal / No significant flood; Class 1: Localized/Moderate mapped to NOAH 5-yr; Class 2: Widespread/Severe mapped to NOAH 25-yr) and their probabilities using `scikit-learn` (Logistic Regression + Random Forest comparison).
   - **100-year stress test:** Kept as an explicit worst-case scenario toggle in Robust MCLP and dashboard (rather than training ML on 0-1 historical 100-year samples).
   - **Fallback / baseline:** PAGASA rainfall warning thresholds (Yellow/Orange/Red) benchmarked directly against ML.
2. **Pre-Positioning Optimization (Robust MCLP):** Scenario-based **Maximin Robust MCLP** (maximizing the minimum covered population across active/likely flood scenarios, plus comparison against expected coverage and current PDRRMO base) chooses standby hubs for $p$ rescue vehicles within response threshold $T$ (15, 20, or 30 min), with flooded roads removed in each scenario.
3. **Flood-Aware Advisory Routing:** Computes shortest passable road paths (Dijkstra) from recommended standby hubs to target barangays on the Bulacan OpenStreetMap (OSM) road network with NOAH Medium/High flooded roads removed (keeping `bridge=yes` / elevated viaducts passable per Green et al. 2017 cutoff rules).

### Fixed Scope Guardrails (Do Not Break)
- **Bulacan Province (24 LGUs: 4 cities, 20 municipalities; ~569 barangays)**, per Thesis Instructor's directive on 29 Nov 2026.
- **Single partner office:** Bulacan Provincial DRRMO (PDRRMO, Capitol Compound, Malolos). Do not make the thesis depend on data from all 24 separate municipal offices.
- **Pre-storm pre-positioning only, NOT live dispatch.** Live dispatch remains with human dispatchers; routes are advisory. Avoids safety/liability issues.
- **Open-data first.** Does not depend on confidential emergency call logs (incident records are optional demand fine-tuning only).
- **Contribution is the location-routing decision under flood uncertainty**, not novel flood physics or pure flood forecasting.
- **Rescue vehicles only**, not evacuation shelters or relief-goods inventory (clear separation from BulSU `CO-302`, `IE-59`, `IE-161`).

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
| Historical & forecast rainfall | PAGASA / Open-Meteo historical & forecast APIs | 3-4 representative Bulacan points | Not yet pulled | Use true forecast archives where possible to avoid leakage |
| Historical flood & suspension days | Bulacan PDRRMO bulletins, NDRRMC sitreps, LGU/DepEd/BulSU announcements | Province-wide Bulacan events | Not yet compiled | Label 3 tiers (Normal / 5-yr / 25-yr); 100-yr as stress test |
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
| 29 Nov 2026 | Aligned Statement of the Problem (`docs/chapter1_sop.md`) with Prof. Camara's BS Math CS SOP guide. | Structured as General Problem + 4 Specific Problems progressing from formal graph/MILP modeling -> predictive/algorithmic integration -> empirical benchmarking (incl. exact MILP vs. greedy optimality gap & runtime, ML vs. PAGASA baseline) -> sensitivity trade-offs & PWA runtime/usability. Zero extra code bloat since HiGHS + greedy + baselines are already built. |
| 29 Nov 2026 | Conducted 4-hole adversarial review and patched SOP directly in Google Doc (`SOP` tab `t.lfxg93n8x4p5`) and local `.docx`/`.md`. | Fixed: (1) added **minimax-regret** alongside worst-case coverage + deterministic MCLP baseline so nested NOAH maps do not collapse multi-scenario robustness; (2) changed demand weights to **flood-exposed barangay population** so dry upland SJDM does not absorb scarce flood trucks; (3) added **river-discharge** features (GloFAS) + **event-block cross-validation**; (4) logged GIS Phase 2 guardrails (GADM/WorldPop barangay fallback + minimum flooded length rule on primary highways to prevent false cuts at unmapped creek bridges). |
| 30 Nov 2026 | Initialized Git repo in `agap/` with `.gitignore`, `README.md`, `AGENTS.md`, `GEMINI.md`, `CLAUDE.md`, and `.cursor/rules/agap.mdc`. | Gives all 4 Group 5 members and their AI agents one live source of truth via GitHub instead of stale manual handoff docs. |
| 30 Nov 2026 | Exported standalone Plain-English and Technical Mathematics interactive HTML guides to `docs/guides/` (with `docs/index.html` redirect) for GitHub Pages. | Gives groupmates and readers a single shareable web link (`https://seanxxotick.github.io/agap-thesis/guides/`) that runs in any browser with zero local setup. |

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
