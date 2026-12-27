import hmac
import logging
import os
import re
from datetime import datetime, timezone
from typing import Optional

import pandas as pd
from fastapi import FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field

from rag import BRANCHES, CHAT_MODEL, CSV_FILE, _retriever, answer

app = FastAPI(title="PICT Website Intelligence API")

ACCESS_CODE = os.getenv("ACCESS_CODE", "").strip()
EXPECTED_YEAR_SPAN = [
    f"{y}-{(y + 1) % 100:02d}" for y in range(2017, 2026)
]


class Question(BaseModel):
    question: str = Field(min_length=3, max_length=300)


def _is_authorized(provided: Optional[str]) -> bool:
    if not ACCESS_CODE:
        return True
    if not provided:
        return False
    return hmac.compare_digest(provided.strip(), ACCESS_CODE)


def _require_auth(x_access_code: Optional[str]):
    if not _is_authorized(x_access_code):
        raise HTTPException(status_code=401, detail="Invalid access code.")


def _weighted_avg(df: pd.DataFrame) -> float:
    offered = df[df["Total"] > 0]
    total = offered["Total"].sum()
    if total <= 0:
        return 0.0
    return round(float((offered["LPA"] * offered["Total"]).sum() / total), 2)


def _weighted_median(df: pd.DataFrame) -> float:
    offered = df[(df["Total"] > 0) & (df["LPA"] > 0)].sort_values("LPA")
    if offered.empty:
        return 0.0
    cumulative = offered["Total"].cumsum()
    half = offered["Total"].sum() / 2.0
    row = offered[cumulative >= half].iloc[0]
    return round(float(row["LPA"]), 2)


def _missing_years() -> list[str]:
    available = set(_retriever.years)
    return [y for y in EXPECTED_YEAR_SPAN if y not in available]


def _extract_sources(question: str) -> tuple[list[dict], list[str], dict]:
    """Parse structured citation metadata from the exact RAG context used for answering."""
    raw_context = _retriever.retrieve(question)
    years = _retriever.find_years(question)
    companies = _retriever.find_companies(question)
    missing = [y for y in years if y not in _retriever.years]
    matched_years = [y for y in years if y in _retriever.years]

    sources: list[dict] = []
    seen: set[str] = set()

    for line in raw_context.splitlines():
        line = line.strip()
        if not line:
            continue
        if line.startswith("SUMMARY of year "):
            m = re.match(r"SUMMARY of year (\d{4}-\d{2}):", line)
            year_label = m.group(1) if m else "Year Summary"
            key = f"year:{year_label}"
            if key not in seen:
                seen.add(key)
                sources.append({
                    "id": key,
                    "type": "year_summary",
                    "label": f"{year_label} Year Summary",
                    "year": year_label if m else None,
                    "detail": line,
                })
        elif line.startswith("SUMMARY "):
            m = re.match(r"SUMMARY (.+?) in (\d{4}-\d{2}):", line)
            if m:
                comp, yr = m.group(1), m.group(2)
                key = f"company:{comp}:{yr}"
                if key not in seen:
                    seen.add(key)
                    sources.append({
                        "id": key,
                        "type": "company_summary",
                        "label": f"{comp} ({yr})",
                        "company": comp,
                        "year": yr,
                        "detail": line,
                    })
        elif line.startswith("DRIVE "):
            m = re.match(r"DRIVE (\d{4}-\d{2}): (.+?) made (\d+) offers at ([\d.]+) LPA", line)
            if m:
                yr, comp, offers, lpa = m.group(1), m.group(2), int(m.group(3)), float(m.group(4))
                key = f"drive:{comp}:{yr}:{lpa}:{offers}"
                if key not in seen:
                    seen.add(key)
                    sources.append({
                        "id": key,
                        "type": "drive",
                        "label": f"{comp} · {yr}",
                        "company": comp,
                        "year": yr,
                        "offers": offers,
                        "lpa": lpa,
                        "detail": line,
                    })

    visual = _build_visual_hint(companies, matched_years)
    return sources, missing, visual


def _build_visual_hint(companies: list[str], matched_years: list[str]) -> Optional[dict]:
    """Return real chart data directly from the CSV when a query targets a company or single year."""
    df = _retriever.df

    # Single company trend across years
    if len(companies) == 1:
        comp = companies[0]
        rows = df[df["Base"] == comp].sort_values("Year")
        if len(rows) > 0:
            yearly = []
            for yr in _retriever.years:
                sub = rows[rows["Year"] == yr]
                offers = int(sub["Total"].sum()) if len(sub) else 0
                offered = sub[sub["Total"] > 0]
                max_lpa = round(float(offered["LPA"].max()), 2) if len(offered) else 0.0
                yearly.append({"year": yr, "offers": offers, "max_lpa": max_lpa})
            if sum(item["offers"] for item in yearly) > 0:
                return {
                    "kind": "company_trend",
                    "title": f"{comp} · Year-wise Offers",
                    "subtitle": f"From {CSV_FILE.name}",
                    "company": comp,
                    "points": yearly,
                }

    # Single year summary breakdown
    if not companies and len(matched_years) == 1:
        yr = matched_years[0]
        rows = df[df["Year"] == yr]
        if len(rows):
            per_comp = rows.groupby("Base")["Total"].sum().nlargest(6)
            return {
                "kind": "year_snapshot",
                "title": f"{yr} · Top Recruiting Companies",
                "subtitle": f"Branch split: CE {int(rows['CE'].sum())}, E&TC {int(rows['E&TC'].sum())}, IT {int(rows['IT'].sum())}, PG {int(rows['PG'].sum())}",
                "year": yr,
                "bars": [{"label": name, "value": int(val)} for name, val in per_comp.items() if val > 0],
                "branches": [{"label": b, "value": int(rows[b].sum())} for b in BRANCHES],
            }

    return None


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model_configured": bool(CHAT_MODEL),
        "auth_required": bool(ACCESS_CODE),
        "records": int(len(_retriever.df)),
        "years": _retriever.years,
        "missing_years": _missing_years(),
    }


@app.get("/check")
def check(x_access_code: Optional[str] = Header(default=None)):
    if not ACCESS_CODE:
        return {"ok": True, "auth_required": False}
    if not _is_authorized(x_access_code):
        raise HTTPException(status_code=401, detail="Invalid access code.")
    return {"ok": True, "auth_required": True}


@app.post("/ask")
def ask(body: Question, x_access_code: Optional[str] = Header(default=None)):
    _require_auth(x_access_code)
    q = body.question.strip()
    try:
        sources, missing_years, visual = _extract_sources(q)
        reply = answer(q)
        return {
            "answer": reply,
            "sources": sources,
            "missing_years": missing_years,
            "visual": visual,
            "dataset": CSV_FILE.name,
        }
    except Exception:
        # Full details go to your terminal, not to the user
        logging.exception("Could not answer the question")
        raise HTTPException(status_code=502, detail="Could not get an answer. Try again.")


@app.get("/analytics")
def analytics(
    year: Optional[str] = Query(default=None),
    x_access_code: Optional[str] = Header(default=None),
):
    _require_auth(x_access_code)
    df = _retriever.df.copy()

    if year and year != "all":
        if year not in _retriever.years:
            raise HTTPException(status_code=404, detail=f"No placement data for year {year}.")
        scoped = df[df["Year"] == year]
    else:
        scoped = df

    offered = scoped[scoped["Total"] > 0]
    highest_row = offered.loc[offered["LPA"].idxmax()] if len(offered) else None

    group_series = scoped.groupby("Group")["Total"].sum() if "Group" in scoped.columns else pd.Series(dtype=float)

    overview = {
        "scope": year or "all",
        "total_offers": int(scoped["Total"].sum()),
        "highest_lpa": round(float(highest_row["LPA"]), 2) if highest_row is not None else 0.0,
        "highest_company": str(highest_row["Company"]) if highest_row is not None else None,
        "highest_year": str(highest_row["Year"]) if highest_row is not None else None,
        "highest_offers": int(highest_row["Total"]) if highest_row is not None else 0,
        "avg_lpa": _weighted_avg(scoped),
        "median_lpa": _weighted_median(scoped),
        "unique_companies": int(scoped["Base"].nunique()),
        "raw_company_labels": int(scoped["Company"].nunique()),
        "total_rows": int(len(scoped)),
        "offered_rows": int(len(offered)),
        "zero_offer_rows": int((scoped["Total"] == 0).sum()),
        "male_offers": int(scoped["M"].sum()),
        "female_offers": int(scoped["F"].sum()),
        "group_i_offers": int(group_series.get("I", 0)),
        "group_ii_offers": int(group_series.get("II", 0)),
        "available_years": _retriever.years,
        "missing_years": _missing_years(),
    }

    yearly = []
    for yr in _retriever.years:
        sub = df[df["Year"] == yr]
        sub_offered = sub[sub["Total"] > 0]
        top_row = sub_offered.loc[sub_offered["LPA"].idxmax()] if len(sub_offered) else None
        g = sub.groupby("Group")["Total"].sum() if "Group" in sub.columns else pd.Series(dtype=float)
        yearly.append({
            "year": yr,
            "offers": int(sub["Total"].sum()),
            "companies": int(sub["Base"].nunique()),
            "drives": int(len(sub)),
            "ce": int(sub["CE"].sum()),
            "entc": int(sub["E&TC"].sum()),
            "it": int(sub["IT"].sum()),
            "pg": int(sub["PG"].sum()),
            "male": int(sub["M"].sum()),
            "female": int(sub["F"].sum()),
            "avg_lpa": _weighted_avg(sub),
            "median_lpa": _weighted_median(sub),
            "max_lpa": round(float(top_row["LPA"]), 2) if top_row is not None else 0.0,
            "max_company": str(top_row["Company"]) if top_row is not None else None,
            "group_i": int(g.get("I", 0)),
            "group_ii": int(g.get("II", 0)),
        })

    branches = [
        {"branch": b, "offers": int(scoped[b].sum())}
        for b in BRANCHES
    ]

    # Package distribution brackets (weighted by number of offers)
    bracket_defs = [
        ("< 5 LPA", 0, 5),
        ("5–10 LPA", 5, 10),
        ("10–20 LPA", 10, 20),
        ("20–40 LPA", 20, 40),
        ("40+ LPA", 40, float("inf")),
    ]
    lpa_brackets = []
    for label, lo, hi in bracket_defs:
        mask = (offered["LPA"] >= lo) & (offered["LPA"] < hi)
        lpa_brackets.append({
            "label": label,
            "offers": int(offered.loc[mask, "Total"].sum()),
            "drives": int(mask.sum()),
        })

    # Top recruiting companies
    comp_grp = (
        scoped.groupby("Base", as_index=False)
        .agg(
            offers=("Total", "sum"),
            drives=("Company", "count"),
            years_active=("Year", "nunique"),
            max_lpa=("LPA", "max"),
            ce=("CE", "sum"),
            entc=("E&TC", "sum"),
            it=("IT", "sum"),
            pg=("PG", "sum"),
        )
        .sort_values(["offers", "max_lpa"], ascending=[False, False])
        .head(12)
    )
    top_recruiters = [
        {
            "company": str(r.Base),
            "offers": int(r.offers),
            "drives": int(r.drives),
            "years_active": int(r.years_active),
            "max_lpa": round(float(r.max_lpa), 2),
            "ce": int(r.ce),
            "entc": int(r.entc),
            "it": int(r.it),
            "pg": int(r.pg),
        }
        for r in comp_grp.itertuples()
    ]

    # Highest-paying drives (with at least 1 offer)
    best_drives = offered.sort_values(["LPA", "Total"], ascending=[False, False]).head(12)
    top_packages = [
        {
            "company": str(r["Company"]),
            "base": str(r["Base"]),
            "year": str(r["Year"]),
            "lpa": round(float(r["LPA"]), 2),
            "offers": int(r["Total"]),
            "ce": int(r["CE"]),
            "entc": int(r["E&TC"]),
            "it": int(r["IT"]),
            "pg": int(r["PG"]),
            "group": str(r["Group"]) if "Group" in r else "",
        }
        for _, r in best_drives.iterrows()
    ]

    # Detect actual branch-sum mismatches in the CSV
    mismatch_mask = df["Total"] != df[BRANCHES].sum(axis=1)
    mismatch_rows = int(mismatch_mask.sum())

    return {
        "overview": overview,
        "yearly": yearly,
        "branches": branches,
        "lpa_brackets": lpa_brackets,
        "top_recruiters": top_recruiters,
        "top_packages": top_packages,
        "data_notes": {
            "missing_years": _missing_years(),
            "zero_offer_rows": int((df["Total"] == 0).sum()),
            "branch_sum_mismatches": mismatch_rows,
            "source_file": CSV_FILE.name,
        },
    }


@app.get("/sources")
def sources(x_access_code: Optional[str] = Header(default=None)):
    _require_auth(x_access_code)
    df = _retriever.df
    stat = CSV_FILE.stat()
    modified = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()

    raw_cols = [c for c in df.columns if c != "Base"]
    schema = []
    for col in raw_cols:
        dtype = str(df[col].dtype)
        if "int" in dtype or "float" in dtype:
            kind = "numeric"
        else:
            kind = "text"
        schema.append({
            "column": col,
            "type": kind,
            "non_null": int(df[col].notna().sum()),
        })

    mismatch_df = df[df["Total"] != df[BRANCHES].sum(axis=1)]
    discrepancies = [
        {
            "company": str(r["Company"]),
            "year": str(r["Year"]),
            "reported_total": int(r["Total"]),
            "branch_sum": int(sum(r[b] for b in BRANCHES)),
        }
        for _, r in mismatch_df.iterrows()
    ]

    year_coverage = []
    for yr in EXPECTED_YEAR_SPAN:
        sub = df[df["Year"] == yr]
        year_coverage.append({
            "year": yr,
            "available": len(sub) > 0,
            "rows": int(len(sub)),
            "offers": int(sub["Total"].sum()) if len(sub) else 0,
        })

    return {
        "primary_source": {
            "name": CSV_FILE.name,
            "kind": "Structured CSV Dataset",
            "records": int(len(df)),
            "offered_records": int((df["Total"] > 0).sum()),
            "zero_offer_records": int((df["Total"] == 0).sum()),
            "unique_companies": int(df["Base"].nunique()),
            "raw_company_labels": int(df["Company"].nunique()),
            "size_bytes": int(stat.st_size),
            "last_modified": modified,
            "years_available": _retriever.years,
            "years_missing": _missing_years(),
            "schema": schema,
        },
        "year_coverage": year_coverage,
        "discrepancies": discrepancies,
        "reference_links": [
            {
                "label": "PICT Official Website",
                "url": "https://pict.edu/",
                "description": "Pune Institute of Computer Technology official portal",
            }
        ],
        "retrieval_method": "Precomputed year/company summaries with TF-IDF (1–2 n-grams) fallback retrieval",
    }


@app.get("/drives")
def drives(
    q: Optional[str] = Query(default=None),
    year: Optional[str] = Query(default=None),
    group: Optional[str] = Query(default=None),
    offered_only: bool = Query(default=False),
    sort: str = Query(default="year_desc"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    x_access_code: Optional[str] = Header(default=None),
):
    _require_auth(x_access_code)
    df = _retriever.df.copy()

    if year and year != "all":
        df = df[df["Year"] == year]
    if group and group in {"I", "II"}:
        df = df[df["Group"] == group]
    if offered_only:
        df = df[df["Total"] > 0]
    if q:
        needle = q.strip().lower()
        df = df[
            df["Company"].str.lower().str.contains(needle, regex=False)
            | df["Base"].str.lower().str.contains(needle, regex=False)
        ]

    sort_map = {
        "year_desc": (["Year", "Total"], [False, False]),
        "year_asc": (["Year", "Total"], [True, False]),
        "offers_desc": (["Total", "LPA"], [False, False]),
        "lpa_desc": (["LPA", "Total"], [False, False]),
        "company_asc": (["Company", "Year"], [True, False]),
    }
    cols, asc = sort_map.get(sort, sort_map["year_desc"])
    df = df.sort_values(cols, ascending=asc)

    total_matched = int(len(df))
    page = df.iloc[offset : offset + limit]

    items = [
        {
            "company": str(r["Company"]),
            "base": str(r["Base"]),
            "year": str(r["Year"]),
            "ce": int(r["CE"]),
            "entc": int(r["E&TC"]),
            "it": int(r["IT"]),
            "pg": int(r["PG"]),
            "male": int(r["M"]),
            "female": int(r["F"]),
            "total": int(r["Total"]),
            "lpa": round(float(r["LPA"]), 2),
            "group": str(r["Group"]) if "Group" in r else "",
        }
        for _, r in page.iterrows()
    ]

    return {"total": total_matched, "offset": offset, "limit": limit, "items": items}