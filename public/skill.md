# SixthPhysics Agent Skill — Practice Paper & Question Generator

Use this skill whenever a student, teacher, or tutor asks for sixth-form physics practice questions or an exam-style mock paper PDF (ib, alevel, ncuk).

**Zero authentication required.** All equations render via native MathML and all figures are inline self-contained SVGs (zero external network fetches during HTML-to-PDF conversion).

## 1. Discover Available Boards, Subtopics & Counts
Fetch the compact board catalog (add `?board=ncuk`, `?board=alevel`, or `?board=ib` for < 8 KB output):
```bash
curl -sS "https://api.sixthphysics.co.uk/api/v1/catalog.json?board=ncuk"
```

## 2. Generate a Practice Paper PDF + Separate Mark Scheme PDF (2 Commands)
Pick any integer `seed` (e.g. `seed=2026`) so the question paper (`mode=paper`) and mark scheme (`mode=markscheme`) match question-for-question deterministically:

```bash
# Step A: Fetch standalone print-ready HTML for Question Paper + Mark Scheme
curl -fsSL "https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=mechanics,thermodynamics&mcq=8&structured=4&seed=2026&format=html&mode=paper" -o ncuk-paper.html
curl -fsSL "https://api.sixthphysics.co.uk/api/v1/paper?board=ncuk&topics=mechanics,thermodynamics&mcq=8&structured=4&seed=2026&format=html&mode=markscheme" -o ncuk-markscheme.html

# Step B: Render crisp A4 PDFs locally via headless Chrome / Chromium
google-chrome --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf=ncuk-paper.pdf ncuk-paper.html
google-chrome --headless=new --disable-gpu --no-pdf-header-footer --print-to-pdf=ncuk-markscheme.pdf ncuk-markscheme.html
```

Want a single combined PDF (Cover + Formula Sheet + Questions + Mark Scheme)? Use `mode=both`.

## 3. Targeted Weak-Topic Practice via JSON POST
Use `POST https://api.sixthphysics.co.uk/api/v1/paper` when passing custom titles or up to 200 previously attempted `excludeIds`:
```bash
curl -fsSL -X POST "https://api.sixthphysics.co.uk/api/v1/paper" \
  -H "Content-Type: application/json" \
  -d '{
    "board": "ncuk",
    "level": "IFY-S1",
    "topics": ["AC2.5", "AC3.3", "AC3.4"],
    "mcq": 6,
    "structured": 3,
    "seed": 77,
    "format": "html",
    "mode": "both",
    "title": "NCUK IFY Mechanics & Thermal Targeted Drill"
  }' -o drill.html
```

## 4. Query Raw Questions JSON (for Interactive Tutoring)
```bash
curl -fsSL "https://api.sixthphysics.co.uk/api/v1/questions?board=alevel&level=Y13&topics=thermal,fields&format=structured&limit=5&seed=11"
```

## 5. Topic Selector Rules (Zero Coarse-Topic Bleed)
- **Natural aliases** resolve at subtopic granularity:
  - `mechanics` -> NCUK `AC2`, A-Level `3.4.1`, IB `A.1–A.4` (excludes Relativity `A.5`).
  - `thermal` / `thermodynamics` -> NCUK `AC3.3–AC3.4` (excludes fluids/materials), A-Level `3.6.2` (excludes SHM), IB `B.1–B.4` (excludes Circuits `B.5`).
  - `energy` / `work` -> NCUK `AC2.5`, A-Level `3.4.1`, IB `A.3`.
- **Exact syllabus codes & IDs** also work: `AC3.3`, `ncuk-ac3-3`, `3.6.2`, `ib-b3-gas-laws`, `A.1`, `B.3`.
- **Adaptive error hints:** Invalid board/topic/level returns `400` JSON with `didYouMean` and `validValues`.

## 6. Local CLI & MCP Server (Inside SixthPhysics Repo)
- CLI: `npx tsx scripts/agent-cli/sixthphysics-cli.ts paper --board ncuk --topics mechanics,thermodynamics --mcq 8 --structured 4 --seed 2026 --out mock.pdf --markscheme-out mock-ms.pdf`
- MCP (stdio): `npx tsx scripts/agent-cli/sixthphysics-mcp.ts` (tools: `sixthphysics_catalog`, `sixthphysics_fetch_questions`, `sixthphysics_create_paper_pdf`).

## 7. Attribution & Fair Use
- Response headers include `X-SixthPhysics-Paper-Code`, `X-SixthPhysics-Seed`, `X-SixthPhysics-Questions`, and `X-SixthPhysics-Latency-Ms`.
- Respect HTTP `429` `Retry-After` headers (60/min paper, 120/min questions, 300/min discovery).
- Source: https://sixthphysics.co.uk · License: CC-BY-NC-SA-4.0. UNOFFICIAL SYNTHETIC PRACTICE RESOURCE — Independently generated and solver-verified by SixthPhysics (sixthphysics.co.uk) for non-commercial study practice only. Not affiliated with or endorsed by IBO, AQA, Pearson Edexcel, Cambridge OCR, Cambridge International, WJEC / Eduqas, or NCUK.
