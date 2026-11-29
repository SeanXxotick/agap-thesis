# Statement of the Problem (SOP) - Concise Final Version

**Working Title:**  
**Agap: A Web-Based Decision Support System for Flood-Scenario Pre-Positioning and Routing of Rescue Vehicles in Bulacan Province Using Rainfall-Driven Flood Scenario Prediction and Robust Maximal Covering Location Optimization**

**Course:** MAT 399c Thesis I (BSM CS 3A-G1, Group 5)  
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

- Scenario weighted graphs $G_s = (V, E_s, w_s)$ from OpenStreetMap + Project NOAH (5-, 25-, 100-yr) with Green et al. (2017) vehicle clearance rules
- Robust MCLP formulations: Minimax Regret and Worst-Case (Maximin) coverage solved via HiGHS MILP solver
- Probabilistic classifiers: Multinomial Logistic Regression & Random Forest on rainfall + GloFAS river-discharge features under event-block cross-validation, benchmarked against PAGASA rainfall warnings
- Sensitivity parameters: fleet size $p$, response-time thresholds $T \in \{15, 20, 30\}$ minutes, Standard Ambulance vs. High-Clearance Rescue Truck, 100-yr stress test
