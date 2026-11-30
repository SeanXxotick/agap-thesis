# Statement of the Problem (SOP) - Concise Final Version

**Working Title:**  
**Agap: A Web-Based Decision Support System for Flood-Scenario Pre-Positioning and Routing of Rescue Vehicles in Bulacan Province Using Rainfall-Driven Flood Scenario Prediction and Robust Maximal Covering Location Optimization**

**Course:** MAT 399c Thesis I (BSM-CS 3A, Group 5)  
**Instructor:** Evelyn R. Camara, Ph.D.  
**Last Updated:** 29 Nov 2026 (synced word-for-word with Google Doc `SOP` tab `t.lfxg93n8x4p5`)

---

## General Problem

During monsoon and typhoon flooding in Bulacan Province, inundated road corridors degrade travel speeds and sever access to low-lying barangays, making static, centralized emergency vehicle basing unreliable precisely when response demand peaks. Existing local emergency tools focus on post-incident reporting rather than formal pre-storm resource positioning under flood uncertainty. This study addresses the lack of a mathematically grounded, computationally efficient pre-positioning and routing framework that links rainfall-driven flood scenario prediction with robust maximal covering location optimization inside an accessible web-based decision support system (**Agap**) for Bulacan Province.

## Specific Problems

Specifically, this study seeks to answer the following questions:

1. How can Bulacan's road network, flood hazard scenarios, and flood-exposed barangay demand be modeled as a scenario-dependent weighted graph and formulated into a Robust Maximal Covering Location Problem (MCLP)?

2. How can a probabilistic flood-scenario classifier be integrated with exact integer optimization and shortest-path routing to determine pre-storm standby locations, passable routes, and road-isolated barangays?

3. How does the proposed framework perform against baseline methods in terms of:
   - (a) out-of-sample flood-scenario prediction accuracy and calibration versus a rule-based rainfall threshold; and
   - (b) flood-exposed population coverage, scenario regret, optimality gap, and runtime versus deterministic, greedy, and centralized-base baselines?

4. What coverage and accessibility trade-offs emerge across varying fleet sizes, response-time thresholds, vehicle clearance levels, and flood severities within the developed web-based decision support system (**Agap**)?

---

## Implementation Details Reserved for Chapter 3 (Methodology)

- Directed scenario weighted graphs $G_s(v) = (V, A_s(v), w_s(\cdot; v))$ from OpenStreetMap + Project NOAH (5-, 25-, 100-yr) with binary min-heap Dijkstra ($O((|V|+|A|)\log|V|)$) and a local NOAH discretization of Green et al. (2017) vehicle clearance principles
- Alpha-reliable ML-to-OR scenario bridge ($\alpha = 0.85$, Daskin, Hesse, & ReVelle, 1997): triggers **Remain at Normal / HQ Operations** when $P(\text{Normal}) \ge 0.85$ (combined flood risk $\le 15\%$) and otherwise optimizes strictly over active flood scenarios $S \subseteq \{\text{5yr}, \text{25yr}, \text{100yr}\}$ (manual 100-yr stress toggle adds `yr100` as a hard constraint with ML probability 0)
- Robust MCLP formulations: **Relative Minimax Regret** ($r \ge (C_s^* - C(x,s))/C_s^*$) and **Relative Maximin** ($z \le C(x,s)/W_s$) solved via **exact 2-step lexicographic HiGHS MILP** (Pass 2a solves primary objective; Pass 2b maximizes expected exposed coverage subject to $r \le r^* + 10^{-6}$ or $z \ge z^* - 10^{-6}$, implementing Theorem 2 continuous $0 \le y_{i,s} \le 1$); single-scenario clairvoyant ideals $C_s^*(J_{\text{dry}}(s))$ and Deterministic MCLP baseline optimize over $J_{\text{dry}}(s)$ while Robust Stage 2 constrains staging to jointly dry hubs $J_S$
- Probabilistic classifiers: Multinomial Logistic Regression & Random Forest on rainfall + GloFAS river-discharge features (ERA5/GloFAS hindcast/perfect-prognosis evaluation plus 2022-2026 Historical Forecast out-of-time check and +/-20% rainfall error sensitivity), labeled via an objective physical flood-sitrep rubric (excluding precautionary class suspensions), evaluated under event-block cross-validation against the **24-hour PAGASA Weather Advisory cumulative rainfall baseline (50/100/200 mm)** (distinct from real-time 1h/3h PAGASA HRWS) and tested end-to-end inside Robust MCLP
- Sensitivity parameters: fleet size $p$, response-time thresholds $T \in \{15, 20, 30\}$ minutes, Standard Ambulance vs. High-Clearance Rescue Truck, 100-yr stress test, and warm-started runtime profiling (formal planner usability surveys are out of scope)
