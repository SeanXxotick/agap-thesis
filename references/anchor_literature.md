# Anchor Literature & Adaptable Methodology Blueprint (Agap - Bulacan Province)

*Compiled: 29 Nov 2026. Status: Verified DOIs via web search; download full PDFs and verify exact equations/author lists before quoting in Chapters 1-3.*

---

## Core Strategy: Adapt a Proven Framework Locally

In applied math / OR / CS theses, adapting a peer-reviewed methodology to a new local context (Bulacan Province) with a clear, defensible extension (upstream rainfall-driven scenario prediction + robust pre-positioning + open-data web DSS for PDRRMO) is standard academic practice. Always cite the source models explicitly as the methodological basis, and clearly state your local adaptations and extensions.

---

## 1. Primary Methodological Anchor (Borrow Core Pipeline Here)

- **Yang, Y., Yin, J., Ye, M., She, D., & Yu, J. (2020).** *Multi-coverage optimal location model for emergency medical service (EMS) facilities under various disaster scenarios: a case study of urban fluvial floods in the Minhang district of Shanghai, China.* **Natural Hazards and Earth System Sciences (NHESS)**, 20, 181-195.
  - **DOI:** `10.5194/nhess-20-181-2020` (Open Access via Copernicus)
  - **What to adapt:**
    1. Return-period flood scenarios overlaid onto a road network to compute degraded EMS travel times and coverage shrinkage.
    2. Scenario-based MCLP optimization maximizing population covered within a target response-time threshold.
    3. Before-vs-after coverage comparison against existing base locations.
  - **Our Bulacan extensions (novelty over Yang et al.):**
    - Shifts from permanent station siting in Shanghai to **pre-storm vehicle pre-positioning + advisory shortest-path routing** across **Bulacan Province (24 LGUs)**.
    - Replaces hydrodynamic simulation with **open Project NOAH 5/25/100-year hazard maps + OpenStreetMap + PSA census**, making it replicable by Philippine LGUs.
    - Adds an **upstream rainfall-driven ML scenario predictor** feeding into a **robust (worst-case / minimax regret) MCLP** inside a working web DSS.

---

## 2. Road-Flooding Cutoff Rule Anchor (Defends Your OSM Edge-Removal Rule)

- **Green, D., Yu, D., Pattison, I., Wilby, R., Bosher, L., Patel, R., Thompson, P., Trowell, K., Draycon, J., Halse, M., Yang, L., & Ryley, T. (2017).** *City-scale accessibility of emergency responders operating during flood events.* **Natural Hazards and Earth System Sciences (NHESS)**, 17, 1-16.
  - **DOI:** `10.5194/nhess-17-1-2017` (Open Access via Copernicus)
- **Coles, D., Yu, D., Wilby, R. L., Green, D., & Herring, Z. (2017).** *Beyond "flood hotspots": Modelling emergency service accessibility during flooding in York, UK.* **Journal of Hydrology**, 546, 419-436.
  - **DOI:** `10.1016/j.jhydrol.2016.12.013`
- **What to adapt:**
  - Exact rule for modifying road network edges based on flood depth and vehicle type (dry = base speed; shallow flood = speed penalty; depth above vehicle threshold = impassable / removed from graph).
  - Maps cleanly onto **Project NOAH hazard depth classes**: Low (< 0.5 m), Medium (0.5-1.5 m), High (> 1.5 m), distinguishing standard ambulances vs. high-clearance rescue trucks.

---

## 3. Optimization Foundations (MCLP & Robust / Minimax Regret)

- **Church, R., & ReVelle, C. (1974).** *The Maximal Covering Location Problem.* **Papers of the Regional Science Association**, 32, 101-118.
  - **DOI:** `10.1007/BF01942293`
  - **Role:** Foundational MCLP formulation; required citation in Chapter 2 and Chapter 3.
- **Robust Min-Max Regret Covering Problems (2022).** *Computational Optimization and Applications.*
  - **DOI:** `10.1007/s10589-022-00391-x` *(verify exact author list upon PDF download)*
  - **Role:** Formalizes robust min-max regret counterparts for covering problems under uncertainty.
- **Minmax Regret Maximal Covering Location Problems with Edge Demands (2021).** *Computers & Operations Research.*
  - **DOI:** `10.1016/j.cor.2020.105181` *(verify exact author list upon PDF download)*
- **Alpha-reliable p-minimax regret: A new model for strategic facility location modeling (1997).** *Location Science.*
  - **DOI:** `10.1016/S0966-8349(97)00008-9` *(verify exact author list upon PDF download)*
  - **Role:** Classic bridge between scenario probabilities (from ML!) and minimax regret robustness (focuses robustness on the high-probability scenario set).

---

## 4. Flood-Aware OSM Routing & Philippine Context

- **Graph-Based Safe-Routing for Flood-Aware Evacuation in Urban Environments (2026).** *ISPRS Annals.*
  - **DOI:** `10.5194/isprs-annals-XII-4-W2-2026-195-2026` *(verify exact author list upon download)*
  - **Role:** Recent OSM + flood-extent graph-based safe routing formulation.
- **UP NOAH + OpenStreetMap Philippine DRRM integration:**
  - *UP NOAH in Building Resilient Philippines; Multi-hazard and Risk Mapping for the Future* (2018), *Procedia Engineering*, 212, 1018-1025 *(verify exact lead author/citation upon download)*.
  - Justifies Project NOAH 5-, 25-, and 100-year return-period hazard layers paired with OSM in the Philippines.

---

## 5. Next Reading Tasks
- [ ] Download open-access PDFs of **Yang et al. (2020)** (`10.5194/nhess-20-181-2020`) and **Green et al. (2017)** (`10.5194/nhess-17-1-2017`) first.
- [ ] Extract Yang et al.'s exact MILP notation and adapt it to our Bulacan robust MCLP formulation in Chapter 3.
- [ ] Find 2-3 Philippine rainfall-to-flood / ML flood severity classification papers (e.g., PAGASA rainfall thresholds / Random Forest / Logistic Regression flood level prediction) to anchor the upstream ML stage.
