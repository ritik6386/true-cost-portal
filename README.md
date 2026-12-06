# True Cost Portal

> **Forensic AI Loan Document Parser & Deterministic Amortization Engine**

**True Cost Portal** is an open-source, privacy-first financial audit tool designed to cut through dense lending agreements. It pairs generative AI for semantic clause deconstruction with an independent deterministic TypeScript calculation engine to expose hidden fees, predatory terms, and true payback liabilities.

---

### Architecture: Zero-PII Client Redaction + Decoupled FastAPI & Next.js

Large language models excel at comprehending complex legal contracts, but are prone to compounding hallucinations when calculating financial amortization schedules—and sending raw loan documents directly to third-party APIs risks exposing sensitive borrower data.

True Cost Portal enforces both **privacy isolation** and **mathematical determinism** across a two-stage pipeline:
```
┌───────────────────────────────────────────────┐        ┌──────────────────────────────────────────────────────┐
│      Next.js 16 Browser Client (Zero-DLP)     │        │        Python FastAPI Asynchronous Backend           │
│                                               │        │        (Port 8000 / Proxy rewrite on /api/*)         │
│  1. PDF.js In-Browser Text Extraction         │  ───►  │                                                      │
│  2. Two-Layer PII Redactor                    │        │  3. Gemini Flash-Lite Structured Parser (SSE/JSON)   │
│     • Layer 1: Regex + Luhn Checksum          │  ◄───  │  4. Pure Python AmortizationEngine                   │
│     • Layer 2: compromise NLP + Loan NER      │        │  5. Raw PDF / Vision Fallback (Explicit Opt-In Only) │
└───────────────────────────────────────────────┘        └──────────────────────────────────────────────────────┘
```

1. **In-Browser Text Extraction & Local PII Redaction:** For digital PDFs, `pdfjs-dist` extracts text locally inside browser RAM and runs a zero-cost two-layer scrubber (`lib/piiRedactor.ts`) replacing PII with reversible typed tokens (`[PERSON_1]`, `[PAN_1]`, `[BANK_ACCOUNT_1]`, etc.) before any byte leaves your device.
2. **Real-Time SSE Streaming Audit:** Scrubbed contract text is streamed to `/api/analyze/text/stream` (with automatic fallback to `/api/analyze/text`), where Google Gemini parses Principal, APR, Term length, Currency, and fine-print "Gotchas" strictly against a Pydantic v2 schema.
3. **Deterministic Math Calculation:** An isolated Python `AmortizationEngine` computes monthly EMIs, total interest accrual, remaining balances, and periodic milestone schedules.
4. **Interactive Audit Dashboard & Local Vault:** Next.js displays live typewriter summaries, Recharts visualizations, a local redaction transparency badge, and a browser-only `redactionMap` restore toggle.

---

## Recent Advancements & Key Features

### 1. Zero-Cost Two-Layer Local PII Redaction Pipeline
- **100% Client-Side Execution (`lib/piiRedactor.ts`, `lib/pdfExtractor.ts`):** Runs completely inside the browser using custom financial patterns + `compromise` NLP without external cloud DLP APIs.
- **Layer 1 (Multi-Country Pattern & Checksum):** Covers all 12 supported currency regions (`INR`, `USD`, `EUR`, `GBP`, `JPY`, `CAD`, `AUD`, `CHF`, `BRL`, `SGD`, `AED`, `CNY`), redacting emails, phones, Passports, Driving Licenses, IBANs (ISO 13616 Mod-97), SWIFT/IFSC/BSB/Sort Codes/Routing numbers, Aadhaar & VID, PAN, SSN, UK NINO, Canada SIN (Luhn), Singapore NRIC/FIN, China 18-digit Resident ID (Mod 11-2), Swiss AHV, UAE Emirates ID, Brazil CPF/CNPJ, Australian TFN/Medicare, Japanese My Number, Indian Voter ID, and Luhn-validated payment cards—while explicitly shielding principal amounts, APRs, and tenures from false positives.
- **Layer 2 (Local NLP + Contextual Loan NER):** Combines `compromise` entity detection with loan-role, honorific, street address, and employer extractors tailored for both Indian and international agreements.
- **Interactive Preview & Scanned PDF Guard (`components/PiiPreviewModal.tsx`):**
  - **Pre-Analyze Review Toggle:** Optionally inspect and manually edit scrubbed text before clicking **Analyze Scrubbed Text**.
  - **Transparency Badge & Local Vault:** View exact redacted category counts and temporarily restore original values locally in the UI via browser-only `redactionMap`.
  - **Scanned PDF Privacy Guard:** Detects image-only PDFs lacking selectable text locally and prompts for explicit user consent before falling back to backend Multimodal Vision.

### 2. High-Performance FastAPI Backend & Ultra-Fast Gemini Pipeline
- **Dedicated Microservice & SSE Streaming:** Exposes `/api/analyze/text`, `/api/analyze/text/stream`, `/api/analyze`, `/api/analyze/stream`, `/api/health`, and root `/health` (for Render keep-alive monitoring) with OpenAPI docs at `/docs`.
- **Sub-2s Verified Model Routing:** Configured fallback chain prioritizing fast structured-output models (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.5-flash`) with model-aware `thinking_config` handling and `20s` per-model timeouts.
- **Extended Proxy Resilience:** Configured Next.js `proxyTimeout: 120000` (120s) in `next.config.ts` with trailing-slash sanitization and graceful SSE-to-JSON fallback.

### 3. Single-Viewport Adaptive UI & Multi-Currency System
- **Daylight & Dark Mode Contrast:** Single-viewport geometric layout featuring a concentric circular orbit loading screen, typewriter result streaming, and high-contrast dark-mode typography.
- **Autonomous Multi-Currency Detection (`lib/currencies.ts`):** Defaults to Indian Rupee (`INR` / `₹`), supports 12 currencies (`USD`, `EUR`, `GBP`, `JPY`, `CAD`, `AUD`, `CHF`, `BRL`, `SGD`, `AED`, `CNY`), and includes an interactive header info popover explaining auto-detection.

---

## Project Directory Structure

```
true-cost-portal/
├── backend/                             # Python FastAPI Asynchronous Backend
│   ├── app/
│   │   ├── api/
│   │   │   └── v1/
│   │   │       ├── endpoints/
│   │   │       │   ├── analyze.py       # PDF & scrubbed-text (/analyze/text, /stream) routes
│   │   │       │   └── health.py        # GET /api/v1/health & /api/health
│   │   │       └── router.py            # API V1 router aggregation
│   │   ├── core/
│   │   │   └── config.py                # Pydantic BaseSettings & Gemini fallback chain
│   │   ├── schemas/
│   │   │   └── analysis.py              # Pydantic v2 domain models & TextAuditRequest
│   │   ├── services/
│   │   │   ├── amortization.py          # Deterministic financial math engine
│   │   │   ├── document_extractor.py    # In-memory PyMuPDF extractor (vision fallback)
│   │   │   ├── gemini_service.py        # Google GenAI SDK structured/streaming client
│   │   │   └── audit_service.py         # Forensic pipeline coordinator
│   │   └── main.py                      # FastAPI app, CORS, and Render /health route
│   ├── tests/                           # 58 Pytest unit & integration tests
│   └── requirements.txt                 # Backend Python dependencies
│
├── app/                                 # Next.js 16 Presentation Layer
│   ├── favicon.ico
│   ├── globals.css                      # Design tokens, Tailwind CSS v4 setup
│   ├── layout.tsx                       # Root layout
│   └── page.tsx                         # Core UI: Dropzone, Loader, Currency, Charts
├── components/
│   └── PiiPreviewModal.tsx              # Local PII review, stats & vault inspection modal
├── lib/
│   ├── __tests__/                       # Frontend unit & integration contract tests
│   ├── currencies.ts                    # Multi-currency formatting & adaptation
│   ├── pdfExtractor.ts                  # In-browser PDF.js text extraction
│   ├── piiRedactor.ts                   # Two-layer local Regex/Luhn + NLP redactor
│   └── utils.ts                         # Class merger utilities (clsx + tailwind-merge)
├── public/
│   └── pdf.worker.min.mjs               # Same-origin Mozilla PDF.js worker
├── next.config.ts                       # Proxies /api/* with 120s timeout to FastAPI
├── package.json                         # Scripts & unified runners
└── README.md                            # Documentation
```

---

## Getting Started

### 1. Setup Backend (Python FastAPI)
```bash
# Navigate to backend
cd backend

# Install dependencies
pip install -r requirements.txt

# Run test suite
python -m pytest tests -v

# Start FastAPI dev server on port 8000
python -m uvicorn app.main:app --reload --port 8000
```

### 2. Setup Frontend (Next.js)
```bash
# In the project root
npm install

# Run frontend unit & contract tests
npm run test:frontend

# Run dev server on port 3000
npm run dev
```

### 3. Unified Runner & Full Test Suite
```bash
# Runs Next.js frontend (3000) and FastAPI backend (8000) concurrently
npm run dev:all

# Runs backend (pytest) and frontend tests
npm test
```

---

## Tech Stack

- **Backend Framework:** [FastAPI](https://fastapi.tiangolo.com/) (ASGI, Python 3.10+)
- **Server:** [Uvicorn](https://www.uvicorn.org/)
- **Data Validation:** [Pydantic v2](https://docs.pydantic.dev/)
- **Local Privacy & PII Redaction:** [compromise](https://compromise.cool/) (client NLP) + custom financial Regex/Luhn validation
- **PDF Extraction:** [PDF.js (`pdfjs-dist`)](https://mozilla.github.io/pdf.js/) in-browser + [PyMuPDF](https://pymupdf.readthedocs.io/) fallback in RAM
- **AI Engine:** [Google Gemini](https://ai.google.dev/) (`gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` / `gemini-3.5-flash`) via official `google-genai` SDK
- **Frontend Framework:** [Next.js 16](https://nextjs.org/) (App Router, Turbopack)
- **Language:** [TypeScript 5](https://www.typescriptlang.org/) & [Python 3.10+](https://python.org/)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com/)
- **Motion & Transitions:** [Framer Motion](https://www.framer.com/motion/)
- **Visualizations:** [Recharts](https://recharts.org/)
- **Iconography:** [Lucide React](https://lucide.dev/)

---

## Legal & Financial Advisory Warning

> [!WARNING]
> **NOT FINANCIAL OR LEGAL ADVICE**
> 
> True Cost Portal is an experimental, automated analysis tool built strictly for educational and informational purposes. 
> - **No Advisory Relationship:** Use of this application does not create a financial advisory, legal, fiduciary, or attorney-client relationship.
> - **Automated Estimates:** Calculations, clause extractions, and plain-English summaries are generated using algorithmic and artificial intelligence models that may not account for every jurisdiction-specific lending statute or unlisted fee.
> - **Consult Licensed Counsel:** Consumer credit agreements, promissory notes, and mortgages are legally binding instruments with significant long-term obligations. Always review your contracts with an independent certified financial advisor or legal counsel before signing.

---

## Repository & Attribution

- **Maintainer:** [ritik.2vedi](https://github.com/ritik6386/true-cost-portal)
- **License:** Copyright © 2026 [ritik.2vedi](https://github.com/ritik6386/true-cost-portal). All rights reserved.
