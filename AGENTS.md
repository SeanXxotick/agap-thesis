# Agap - Shared Agent Context & Project Rules

This repository is the live single source of truth for **Group 5 (BulSU BSM CS 3A-G1, MAT 399c Thesis I & II)**.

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
- **Core Math Rules:**
  - Weight demand by **flood-exposed barangay population** (never raw total population, which sends flood trucks to dry upland SJDM).
  - Include **minimax-regret** alongside worst-case coverage (pure maximin over nested Project NOAH 5/25/100-yr maps collapses to a single-scenario solve).
  - Evaluate ML classifiers under **event-block cross-validation** (never random day splits) and benchmark against a simple PAGASA rainfall warning rule.
  - Explicitly flag barangays with zero passable land paths as **Road-Isolated (Water / Amphibious Rescue Needed)**.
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
