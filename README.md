# Agap - Bulacan Flood-Scenario Rescue Pre-Positioning & Routing DSS

MAT 399c Thesis I & II (Bulacan State University, BSM CS 3A, Group 5).

## Interactive Guides

Explore how Agap works directly in your browser (hosted via GitHub Pages):

- **Guides Hub:** https://seanxxotick.github.io/agap-thesis/guides/
- **Plain-English Guide (non-technical overview & hands-on sims):** https://seanxxotick.github.io/agap-thesis/guides/agap_plain_english_guide.html
- **Technical Mathematics & Proofs Guide (graphs, Softmax, Robust MILP, worked proofs):** https://seanxxotick.github.io/agap-thesis/guides/agap_math_guide.html

## Repository Layout

- `PROJECT_NOTES.md` - Live project log, scope guardrails, data status, decision log, and checklist
- `AGENTS.md` (with pointers in `GEMINI.md`, `CLAUDE.md`, `.cursor/rules/agap.mdc`) - Auto-loaded context rules for every groupmate's AI assistant
- `docs/` - Statement of the Problem (`chapter1_sop.md`, `Agap_Statement_of_the_Problem.docx`) and standalone interactive guides (`docs/guides/`)
- `letters/` - Bulacan PDRRMO operational data request (`pdrrmo-data-request.tex`)
- `references/` - BulSU thesis library audit and peer-reviewed anchor papers
- `agap-web/` - Next.js PWA decision support system (Leaflet map + client-side HiGHS-WASM MILP solver)

## Team Workflow (Keep Everyone Synced)

1. Before starting work: `git pull`
2. Open this folder in your editor/AI tool (it automatically reads `AGENTS.md` and `PROJECT_NOTES.md`)
3. When done: verify `PROJECT_NOTES.md` is updated, then `git add . && git commit -m "Short description" && git push`

## Run Web Prototype Locally (Windows PowerShell)

```powershell
cd agap-web
npm.cmd install
npm.cmd run dev
```

Open `http://localhost:3000`.
