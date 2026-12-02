# Data Protection Impact Assessment (DPIA) — Optional AI Auto-Grader

**Controller:** Dmitrii Burkov (Individual Operator / Maintainer, SixthPhysics)  
**Service:** SixthPhysics (`https://sixthphysics.co.uk`)  
**DPIA Date:** 2026-12-02  
**Review Cycle:** Annual or prior to adding any authentication, telemetry, or upstream LLM provider change  
**Privacy Contact:** `legal@sixthphysics.co.uk`  

---

## 1. Purpose & Description of Processing

SixthPhysics is a zero-login, statically exported physics practice web application (`output: "export"` on GitHub Pages behind Cloudflare). Students — typically aged **16–19** (UK Year 12–13 / Sixth Form, IB Diploma Year 1–2, and NCUK IFY learners) — can browse questions, answer multiple-choice items locally, and optionally grade structured written working using either:

1. **Instant manual `M1`/`A1` self-marking** (100% client-side in memory or browser `localStorage`, zero network calls); or
2. **Optional `AI Grade` / `AI Grade all written` buttons** on structured practice questions (`StructuredInteraction`) and post-mock review (`MockExamView`).

When a user **explicitly clicks** `AI Grade` or `AI Grade all written`, the client (`lib/sixthphysics-web/ai-grader.ts`) sends an HTTPS `POST` request to `https://apicuts.ai/v1/public/sixthphysics/grade` containing **only**:

```json
{
  "questionId": "<synthetic-bank-item-id>",
  "syllabus": "ib | alevel | ncuk",
  "partNotes": { "<partId>": "<sanitized user working>" }
}
```

Verified client-side data minimization guards (`lib/sixthphysics-web/ai-grader.ts`):
- Control characters (`\x00–\x1F`, `\x7F` excluding tabs/newlines) are stripped;
- Input is truncated at **`600` characters per part** and **`1,500` characters total** (`AI_GRADER_MAX_PART_CHARS`, `AI_GRADER_MAX_TOTAL_CHARS`);
- Request aborts cleanly after **`18,000 ms`** (`AI_GRADER_TIMEOUT_MS`);
- No user account ID, name, email, school identifier, analytics cookie, session token, or browser fingerprint is attached by the SixthPhysics client.

---

## 2. Necessity, Proportionality & Data Minimization

- **Strictly opt-in per action:** Zero background polling, autosave uploads, or keystroke logging occurs. Students can opt out completely by using manual `M1`/`A1` mark-scheme toggles.
- **No direct user-entered PII requested:** Adjacent inline notices (`data-testid="ai-grader-privacy-hint"` and `data-testid="batch-ai-grader-privacy-hint"`) prominently warn students **not** to enter personal names, emails, or identifying details into working boxes and link directly to `/legal/#privacy`.
- **Lawful basis (UK GDPR Art. 6(1)(f) / Art. 6(1)(a) & PECR):**
  - **Optional AI Grading:** Explicit user-initiated action (consent / legitimate interest in fulfilling a directly requested study-feedback tool) with complete offline manual fallback.
  - **Local browser storage (`localStorage`):** `sixthphysics.progress.v1` and `sixthphysics.theme.v1` remain wholly client-side (`0` cookies set by SixthPhysics) solely to preserve user preferences/progress at the user's request (`PECR Reg. 6` strictly necessary exemption + explicit one-click disable/clear controls in `/legal/#privacy` and footer modal `sixthphysics.storage.disabled.v1`).

---

## 3. UK GDPR & Age-Appropriate Design Code (Children's Code) Controls

Because pre-university learners include 16–17 year olds, SixthPhysics applies high-privacy-by-default engineering aligned with the ICO Age Appropriate Design Code:

| Children's Code Principle | Implemented Engineering Control |
| --- | --- |
| **Detrimental use / Profiling / Tracking** | **Disabled by default.** Zero analytics (`gtag`, Plausible, PostHog, pixels), zero behavioural profiling, zero ad trackers, zero Google Fonts / external CDN requests. |
| **Data Minimization** | Maximum `600` chars/part (`1,500` chars total); `{ questionId, syllabus, partNotes }` only; zero account creation or persistent user profiles. |
| **Transparency (Clear Notice)** | Dedicated `/legal/#privacy` notice + inline privacy hints directly beside both `AI Grade` and `AI Grade all written` buttons + 1-click Local Storage toggle. |
| **Security & Infrastructure** | TLS 1.2+ in transit (`https://apicuts.ai/v1/public/sixthphysics/grade`), zero API keys in frontend bundle, self-hosted WOFF2 fonts & KaTeX CSS (`public/` / `app/fonts/`). |

---

## 4. Upstream Processor & Operational Risk Register

| Risk | Likelihood | Impact | Mitigation Status |
| --- | --- | --- | --- |
| **Student types name or personal details into free-text answer box** | Medium | Low–Medium | Mitigated via inline warnings on both `StructuredInteraction` and `MockExamView` + character cap (`1,500` total chars) + `/legal/#privacy` guidance. |
| **Third-party AI API ToS age restriction on fallback provider (`gemini-3.5-flash-lite`)** | Medium | High | **Operational Action Required on `apicuts-vps`:** Frontend displays neutral notice; `sixthphysics-grader.service` (hosted outside this repo on `apicuts-vps`) currently configures Groq primary (`Qwen 3.6/3.8 27B` / open-weight) with `gemini-3.5-flash-lite` Tier-2 fallback (per `docs/PROJECT_CONTEXT.md`). **Server operator must remove Google Gemini API fallback from `sixthphysics-grader.service`** and route solely through commercial-permission / open-weight inference (`Groq` / self-hosted `Qwen3.5-9B`) under a signed DPA before advertising under-18 availability, as Gemini Terms prohibit standard unpaid/non-Vertex consumer access for users under 18 without appropriate institutional workspace agreements. |
| **Standard server access logs / IP retention at edge (`Cloudflare` / `apicuts.ai`)** | Low | Low | Documented transparently in `/legal/#privacy`; client sets zero cookies and disables all analytics/marketing telemetry. |
| **Local shared-device storage exposure (`localStorage`)** | Low | Low | Mitigated via one-click `"Disable local storage"` toggle (`sixthphysics.storage.disabled.v1 = '1'`) and `"Clear saved progress"` action accessible from any page footer modal and `/legal/#privacy`. |

---

## 5. Sign-Off & Residual Actions

- **Codebase & static frontend mitigations:** Complete (`lib/sixthphysics-web/progress-store.ts`, `components/sixthphysics/local-storage-controls.tsx`, `app/legal/page.tsx`, inline grader notices).
- **Remaining operational server action (`apicuts-vps`, outside git repository):** Remove `gemini-3.5-flash-lite` fallback from `sixthphysics-grader.service` and confirm written zero-retention / non-training DPA configuration with Groq / `apicuts.ai`.
