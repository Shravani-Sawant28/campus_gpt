# PICT Website Intelligence

An AI-powered placement intelligence and analytics workspace that makes it easy for students to explore and understand PICT college placements in plain English — combining a **hybrid RAG chatbot** with a **live analytics dashboard**, **grounded source citations**, and a **searchable drive explorer**.

### Why This Project Exists
All PICT placement records were previously accessible only on **[pict.live](https://pict.live)**, making it tedious for students to look up specific companies, compare packages across years, or check branch-wise trends.

To solve that, the project started in three simple stages:
1. **Data Collection:** Scraped the placement tables from `pict.live` using a Python script (originally `app.py`) and saved the structured records into `pict_placements_2017_to_2026.csv`.
2. **Grounded RAG Engine:** Built a retrieval pipeline (`rag.py`) using `pandas`, precomputed summaries, and TF-IDF search, connected to an LLM via the **Velona API** (`VELONA_API_KEY`).
3. **Web App & Analytics Dashboard:** Wrapped the pipeline in a FastAPI backend (`app.py`, `ui.py`) and a modern SaaS-style web interface with access control, citations, and live charts.

> **Note:** Placement statistics, charts, and citations are computed directly from the CSV dataset using `pandas` (zero LLM arithmetic). The LLM is used strictly for natural-language explanations grounded in the retrieved context.

---

## Key Features

- **Invitation-Only Access Gate** — Server-side `X-Access-Code` authentication using constant-time verification (`hmac.compare_digest`), protecting `/check`, `/ask`, `/analytics`, `/sources`, and `/drives`.
- **Natural-Language RAG Assistant** — Ask questions about companies, packages, branch totals, gender splits, and academic years. Answers include:
  - Safe Markdown rendering (headings, bullet lists, tables, code blocks with copy buttons)
  - Clickable numbered **source citation chips** displaying the exact retrieved context line
  - Automatic **unavailable-data callouts** (e.g., `2024-25` is flagged as missing)
  - Inline SVG trend/snapshot charts for single-company and single-year queries
  - Persistent multi-conversation history (`localStorage`)
- **Placement Analytics Dashboard** — Live year-filterable dashboard computed directly from the CSV:
  - KPI cards: Total Offers, Highest Package, Weighted Average & Median LPA, Recruiting Companies
  - Year-wise trend chart (`Offers`, `Avg / Median LPA`, `Highest LPA`) with an explicit gap marker for missing years
  - Branch share donut & stacked yearly comparison (`CE`, `E&TC`, `IT`, `PG`)
  - Package distribution brackets, gender split, Group I / II split, Top Recruiters, and Highest-Paying Drives tables
- **Data Sources & Drive Explorer** — Displays indexed CSV metadata, 9-year coverage grid, dataset schema, detected data quality discrepancies, and a live searchable / sortable / paginated table of all 882 drives.
- **Settings & UX** — Light / Dark / System theme support (defaulting to a crisp Navy `#142B4E` + Orange `#FF8A1D` light theme), display preference toggles, JSON chat export, responsive desktop/tablet/mobile layout, collapsible sidebar, and live `/health` status.

---

## Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (Zero-Build Vanilla ES Modules)"]
        UI["index.html + static/styles.css\n(Navy #142B4E & Orange #FF8A1D)"]
        Gate["Access Code Gate\n(sessionStorage X-Access-Code)"]
        Chat["Chat View & History\n(static/app.js, markdown.js)"]
        Dash["Analytics Dashboard\n(static/views/analytics.js, charts.js)"]
        Src["Data Sources & Explorer\n(static/views/sources.js)"]
        Set["Settings & Diagnostics\n(static/views/settings.js)"]
    end

    subgraph Server["Backend (FastAPI · ui.py & app.py)"]
        Auth["Auth Guard\n_require_auth() · hmac.compare_digest"]
        Static["StaticFiles Mount\nGET / & GET /static/*"]
        EP_Health["GET /health"]
        EP_Check["GET /check"]
        EP_Ask["POST /ask\n_extract_sources() + answer()"]
        EP_Analytics["GET /analytics?year=..."]
        EP_Sources["GET /sources & GET /drives"]
    end

    subgraph Ingest["Data Ingestion (Offline)"]
        Site["pict.live\nOriginal placement portal"]
        Scraper["Python Scraper Script\n(initial app.py)"]
        CSV[("pict_placements_2017_to_2026.csv\n882 drive rows · 8 academic years")]
        Site --> Scraper --> CSV
    end

    subgraph Core["RAG & Data Engine (rag.py)"]
        Loader["load_data()\npandas DataFrame (_retriever.df)"]
        Retriever["Retriever\n• Exact year & company lookup\n• Precomputed SUMMARY lines\n• TF-IDF (1–2 n-grams) fallback"]
    end

    LLM["Velona API (OpenAI-Compatible)\n(VELONA_API_KEY · CHAT_MODEL\ntemperature = 0)"]

    UI --> Gate
    Gate --> Chat & Dash & Src & Set
    UI -.->|loads assets| Static

    Gate -->|X-Access-Code| EP_Check
    Chat -->|POST question| Auth
    Dash -->|GET aggregates| Auth
    Src -->|GET metadata & rows| Auth
    Set -->|GET status| EP_Health

    Auth --> EP_Ask & EP_Analytics & EP_Sources
    EP_Analytics --> Loader
    EP_Sources --> Loader
    EP_Ask --> Retriever
    EP_Ask -->|grounded prompt + context| LLM
    LLM -->|natural-language answer| EP_Ask
    Loader --- CSV
    Retriever --- Loader
```

### How a Chat Query Flows
1. The client sends `POST /ask` with `{ "question": "..." }` and the `X-Access-Code` header.
2. `app.py` verifies the access code (when `ACCESS_CODE` is configured in `.env`).
3. `_extract_sources()` inspects `_retriever.retrieve(question)` to collect exact citation chips, detect missing academic years, and attach real CSV chart data (`visual`) when relevant.
4. `rag.answer(question)` sends the retrieved context and strict grounding system prompt to the configured OpenAI-compatible LLM (`temperature=0`).
5. The API returns `{ answer, sources, missing_years, visual, dataset }`, which the UI renders with Markdown, charts, and clickable citations.

---

## Tech Stack

| Layer | Technologies Used |
| --- | --- |
| **Backend API** | Python, FastAPI, Uvicorn, Pydantic |
| **Data & Retrieval** | `pandas`, `scikit-learn` (`TfidfVectorizer` + `linear_kernel`), regex/base-name entity matching |
| **LLM Integration** | `openai` Python SDK (OpenAI-compatible endpoint via `VELONA_BASE_URL`), `python-dotenv` |
| **Frontend** | Zero-build HTML5, CSS3 design system, vanilla JavaScript ES Modules |
| **Visualization & Markdown** | Custom dependency-free responsive SVG charts & XSS-safe Markdown renderer |
| **Client Storage** | `localStorage` (conversations, theme, preferences), `sessionStorage` (access code token) |

> No Node.js, npm build step, or external CDN libraries are required.

---

## Project Structure

```text
campus_gpt/
├── app.py                          # FastAPI routes, auth guard, analytics, sources, citations
├── ui.py                           # Entry point serving index.html and /static assets
├── rag.py                          # CSV loader, Retriever (exact + TF-IDF), LLM answer() & CLI
├── index.html                      # App shell, access screen, workspace layout & modals
├── pict_placements_2017_to_2026.csv # Indexed placement dataset (882 rows)
├── requirements.txt                # Python dependencies
├── .env                            # Local environment config (gitignored)
├── .gitignore
├── README.md
└── static/
    ├── styles.css                  # Design tokens, light/dark themes & responsive styles
    ├── app.js                      # Main controller (auth gate, sidebar, chat, modals)
    ├── api.js                      # Centralized fetch wrapper with X-Access-Code header
    ├── icons.js                    # Reusable Lucide-style SVG icon set
    ├── markdown.js                 # Safe Markdown parser & table/code renderer
    ├── charts.js                   # Interactive SVG line, stacked bar, bar & donut charts
    ├── storage.js                  # localStorage / sessionStorage helpers
    └── views/
        ├── analytics.js            # Placement Analytics dashboard view
        ├── sources.js              # Data Sources & live Drive Explorer view
        └── settings.js             # Settings, export/clear & /health diagnostics view
```

---

## Getting Started

### 1. Prerequisites
- Python **3.10+** (tested on Python 3.11)
- An API key and model for an OpenAI-compatible chat endpoint

### 2. Install Dependencies
```powershell
cd D:\PICT_GPT\campus_gpt
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 3. Configure `.env`
Create a `.env` file inside `campus_gpt/`:

```env
VELONA_API_KEY=your-api-key
VELONA_BASE_URL=https://velona.in/v1
CHAT_MODEL=your-model-name
ACCESS_CODE=your-access-code
```

| Variable | Required | Description |
| --- | --- | --- |
| `VELONA_API_KEY` | Yes (for chat) | API key for the LLM provider |
| `VELONA_BASE_URL` | No | Defaults to `https://velona.in/v1` |
| `CHAT_MODEL` | Yes (for chat) | Model identifier used for chat completions |
| `ACCESS_CODE` | Recommended | If set, protects `/check`, `/ask`, `/analytics`, `/sources`, and `/drives`. If unset, the app runs in open preview mode. |

> **Tip:** `uvicorn --reload` watches Python files, not `.env`. Restart the server whenever you edit `.env`.

### 4. Run the Web Application
From inside `campus_gpt/`:
```powershell
cd D:\PICT_GPT\campus_gpt
uvicorn ui:app --reload
```

Or from the parent folder `D:\PICT_GPT`:
```powershell
uvicorn ui:app --app-dir campus_gpt --reload
```

Open **http://127.0.0.1:8000** in your browser and enter your configured `ACCESS_CODE`.

### 5. Optional: Run CLI Mode
You can also query the RAG pipeline directly in your terminal:
```powershell
cd D:\PICT_GPT\campus_gpt
python rag.py
```

---

## API Endpoints

| Method | Path | Auth Required | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | No | Serves the web UI (`index.html`) |
| `GET` | `/static/*` | No | Serves CSS and ES module assets |
| `GET` | `/health` | No | Returns server status, record count, years, and auth mode |
| `GET` | `/check` | Yes (if configured) | Verifies the `X-Access-Code` header |
| `POST` | `/ask` | Yes (if configured) | Runs RAG retrieval + LLM completion; returns `answer`, `sources`, `missing_years`, and optional `visual` data |
| `GET` | `/analytics` | Yes (if configured) | Computes live aggregates (optional `?year=YYYY-YY`) |
| `GET` | `/sources` | Yes (if configured) | Returns dataset metadata, schema, year coverage, and discrepancies |
| `GET` | `/drives` | Yes (if configured) | Searchable, filterable, sortable, paginated CSV drive rows |

---

## Dataset Overview & Known Notes

Source file: `pict_placements_2017_to_2026.csv` *(scraped from `pict.live`)*

- **Total rows:** 882 (`806` drives with offers > 0, `76` zero-offer/pending rows excluded from weighted averages)
- **Total offers recorded:** 4,795 *(counts represent offers, not necessarily unique students)*
- **Academic years indexed:** `2017-18`, `2018-19`, `2019-20`, `2020-21`, `2021-22`, `2022-23`, `2023-24`, `2025-26`
- **Missing year:** `2024-25` is not present in the dataset and is explicitly flagged in both chat responses and dashboard trend charts
- **Data quality notes:** 3 historical rows have slight discrepancies between the reported `Total` column and `CE + E&TC + IT + PG` (`Accenture` 2017-18, `Persistent` 2017-18, `UBS` 2021-22), surfaced automatically in the **Data Sources** view.
- **Branches tracked:** `CE`, `E&TC`, `IT`, `PG` (plus `M`, `F`, `LPA`, `Total LPA`, `Group`)

---

## Security Notes

- Keep `.env` untracked (already listed in `.gitignore`).
- Never hardcode API keys or `ACCESS_CODE` values in frontend files.
- Markdown rendering escapes raw HTML and allows only `http://`, `https://`, and `mailto:` links to prevent XSS.
