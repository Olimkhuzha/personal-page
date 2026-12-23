#!/usr/bin/env python3
"""MercyMed Staff CMS backend.

Supports two modes:
  - Live AI mode (default): uses the Google Antigravity Python SDK
    with model="gemini-2.5-flash" to propose structured CMS edits.
  - Offline mode (`--offline`): uses a deterministic local parser so
    every feature works without network access or API keys.

Binds host 0.0.0.0 and port=int(os.environ.get("PORT", 8000)) for Render.com.
Leaves every original MercyMed site file completely untouched.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import datetime
import json
import mimetypes
import os
import re
import sys
import tempfile
import threading
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "cms_data.json"
MODEL_NAME = "gemini-2.5-flash"

TIME_RE = re.compile(r"^(?:[01]\d|2[0-3]):[0-5]\d$")
ANY_TIME_TOKEN_RE = re.compile(r"\b(\d{1,2}):(\d{2})\b")
SAFE_PHOTO_RE = re.compile(r"^(?:https?://\S+|img/[a-zA-Z0-9_./-]+)?$")
SAFE_LINK_RE = re.compile(r"^(?:https?://\S+|services\.html(?:#[a-zA-Z0-9_-]+)?)?$")
SAFE_ANN_LINK_RE = re.compile(
    r"^(?:https?://\S+|(?:index|services|doctors|international|organisations|about|booking|contact)\.html(?:#[a-zA-Z0-9_-]+)?)?$"
)
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
NEGATIVE_PRICE_RE = re.compile(r"(?:^|\s)-\s*\d")

MAX_BODY_BYTES = 1_000_000
MAX_HOURS_ROWS = 30
MAX_TEAM_CARDS = 60
MAX_SERVICES = 40
MAX_ANNOUNCEMENTS = 30

STATE_LOCK = threading.Lock()
OFFLINE_MODE = False
PENDING_PROPOSALS: dict[str, dict[str, Any]] = {}


def default_data() -> dict[str, Any]:
    """Seed data mirrored (read-only) from MercyMed's existing js/data.js."""
    return {
        "opening_hours": [
            {
                "id": "hrs-clinic-weekdays",
                "day": "Mon–Fri (Clinic)",
                "open": "09:00",
                "close": "18:00",
                "closed": False,
                "note": "Consultations by appointment & walk-in",
            },
            {
                "id": "hrs-lab-weekdays",
                "day": "Mon–Fri (Lab tests)",
                "open": "08:00",
                "close": "12:00",
                "closed": False,
                "note": "30% partner discount passed to patients",
            },
            {
                "id": "hrs-saturday",
                "day": "Saturday",
                "open": "09:00",
                "close": "14:00",
                "closed": False,
                "note": "Morning consultations",
            },
            {
                "id": "hrs-sunday",
                "day": "Sunday",
                "open": "",
                "close": "",
                "closed": True,
                "note": "Closed — WhatsApp messages answered Monday",
            },
        ],
        "team": [
            {
                "id": "lukas",
                "name": "Lukas Rafael Meier-Landolt",
                "role": "Pediatric hematologist-oncologist, pediatrician",
                "years": "12",
                "languages": "de, fr, en",
                "bio": "Swiss pediatrician who also sees children with blood disorders and cancer. Consults in German, French and English.",
                "photo": "img/team/lukas-200.webp",
            },
            {
                "id": "nancy",
                "name": "Nancy Yau",
                "role": "Pediatrician",
                "years": "17",
                "languages": "en, zh",
                "bio": "Pediatrician on our international team. She also sees patients in Chinese.",
                "photo": "img/team/nancy-200.webp",
            },
            {
                "id": "jonathan",
                "name": "Jonathan Williams",
                "role": "Chief doctor, pediatrician",
                "years": "10",
                "languages": "en",
                "bio": "Chief doctor and pediatrician. Co-founded the mobile clinics that MercyMed grew out of.",
                "photo": "img/team/jonathan-200.webp",
            },
            {
                "id": "irina",
                "name": "Irina Pak",
                "role": "Pediatrician, therapist",
                "years": "16",
                "languages": "ky, ru",
                "bio": "Pediatrician and family doctor from Kyrgyzstan who sees both children and adults.",
                "photo": "img/team/irina-200.webp",
            },
            {
                "id": "nasyikat",
                "name": "Nasyikat Dononbaeva",
                "role": "Pulmonologist, therapist, highest category",
                "years": "13",
                "languages": "ky, ru",
                "bio": "Internal medicine doctor and pulmonologist caring for adults with lung conditions.",
                "photo": "img/team/nasyikat-200.webp",
            },
            {
                "id": "symbat",
                "name": "Symbat Sadyrbaeva",
                "role": "Obstetrician-gynecologist",
                "years": "6",
                "languages": "ky, ru",
                "bio": "Gynecologist seeing women for consultations and pregnancy care.",
                "photo": "img/team/symbat-200.webp",
            },
            {
                "id": "makhabat",
                "name": "Makhabat Alieva",
                "role": "Director, doula",
                "years": "24",
                "languages": "ky, ru",
                "bio": "Nurse, director and certified doula. Started the mobile clinics and runs birth preparation courses.",
                "photo": "img/team/makhabat-200.webp",
            },
            {
                "id": "nabat",
                "name": "Nabat Gasymova",
                "role": "Pediatric anesthesiologist, pediatrician",
                "years": "4",
                "languages": "ky, ru",
                "bio": "Pediatrician and intensive care doctor from Kyrgyzstan.",
                "photo": "img/team/nabat-200.webp",
            },
            {
                "id": "madison",
                "name": "Madison Smith",
                "role": "Physical therapist",
                "years": "",
                "languages": "en",
                "bio": "Physical therapist on our international team helping patients regain movement and strength.",
                "photo": "img/team/madison-200.webp",
            },
            {
                "id": "nargiza",
                "name": "Nargiza Islamova",
                "role": "Ultrasound specialist",
                "years": "",
                "languages": "ky, ru",
                "bio": "Performs ultrasound scans at the clinic after a doctor's referral.",
                "photo": "",
            },
        ],
        "services": [
            {
                "id": "pediatrics",
                "name": "Pediatrics",
                "audience": "Children 0–18",
                "price": "from 1,750 som",
                "description": "Check-ups, vaccinations and treatment for children from birth to 18.",
                "link": "services.html#pediatrics",
            },
            {
                "id": "family",
                "name": "Family medicine",
                "audience": "Adults",
                "price": "from 1,800 som",
                "description": "Adult therapy, chronic conditions and preventive care.",
                "link": "services.html#family",
            },
            {
                "id": "hematology",
                "name": "Pediatric hematology & oncology",
                "audience": "Children",
                "price": "from 3,500 som",
                "description": "Consultations with a pediatric hematologist-oncologist, coordinated with specialised hospitals.",
                "link": "services.html#hematology",
            },
            {
                "id": "pulmonology",
                "name": "Pulmonology",
                "audience": "Adults",
                "price": "",
                "description": "Diagnosis and treatment of asthma, bronchitis and other lung conditions.",
                "link": "services.html#pulmonology",
            },
            {
                "id": "obgyn",
                "name": "Obstetrics & gynecology",
                "audience": "Women",
                "price": "",
                "description": "Pregnancy care, gynecology consultations and birth preparation courses with a certified doula.",
                "link": "services.html#obgyn",
            },
            {
                "id": "physio",
                "name": "Physiotherapy",
                "audience": "Children and adults",
                "price": "from 2,000 som",
                "description": "Rehabilitation for children and adults.",
                "link": "services.html#physio",
            },
            {
                "id": "ultrasound",
                "name": "Ultrasound, ECG & screening",
                "audience": "Children and adults",
                "price": "",
                "description": "Ultrasound, ECG, vision testing and audiometry on site.",
                "link": "services.html#ultrasound",
            },
            {
                "id": "checkups",
                "name": "Preventive check-ups",
                "audience": "Children and adults",
                "price": "",
                "description": "Growth and development checks, vision screening, ECG, anemia and diabetes screening, and lab tests.",
                "link": "services.html#checkups",
            },
            {
                "id": "documents",
                "name": "Medical documents",
                "audience": "School, travel, work, insurance",
                "price": "",
                "description": "Certificates and reports for school, flying, travel, employment and insurance.",
                "link": "services.html#documents",
            },
            {
                "id": "lab",
                "name": "Lab tests at 30% off",
                "audience": "Children and adults",
                "price": "30% off all tests",
                "description": "Partner laboratories give MercyMed a 30% discount and we pass all of it on to you. Mon–Fri 08:00–12:00.",
                "link": "services.html#lab",
            },
            {
                "id": "psychology",
                "name": "Psychology",
                "audience": "Children and parents",
                "price": "",
                "description": "Support for children, parents and the whole family.",
                "link": "services.html#psychology",
            },
            {
                "id": "home",
                "name": "Home visits",
                "audience": "Children",
                "price": "",
                "description": "A doctor comes to you when your child is too unwell to travel.",
                "link": "services.html#home",
            },
        ],
        "announcements": [
            {
                "id": "ann-lab-discount",
                "title": "30% off all lab tests",
                "date": "2026-10-10",
                "summary": "Our partner laboratories, including Express Plus, give the clinic a 30% discount, and we pass all of it on to patients. Tests are taken Monday to Friday, 08:00–12:00.",
                "link": "services.html#lab",
                "active": True,
            },
            {
                "id": "ann-hematology",
                "title": "Pediatric hematology and oncology at MercyMed",
                "date": "2026-10-20",
                "summary": "Lukas Rafael Meier-Landolt consults children with blood disorders and cancer, together with specialised hospitals.",
                "link": "doctors.html",
                "active": True,
            },
            {
                "id": "ann-whatsapp-booking",
                "title": "Book through WhatsApp",
                "date": "2026-10-01",
                "summary": "Fill in four fields on the site and WhatsApp opens with a ready message to our administrator.",
                "link": "booking.html",
                "active": True,
            },
        ],
    }


def load_data() -> dict[str, Any]:
    if DATA_FILE.exists():
        try:
            raw = json.loads(DATA_FILE.read_text(encoding="utf-8"))
            if isinstance(raw, dict) and isinstance(raw.get("opening_hours"), list) and isinstance(raw.get("team"), list):
                if not isinstance(raw.get("services"), list):
                    raw["services"] = default_data()["services"]
                if not isinstance(raw.get("announcements"), list):
                    raw["announcements"] = default_data()["announcements"]
                return raw
        except (OSError, json.JSONDecodeError):
            pass
    return default_data()


def save_data(data: dict[str, Any]) -> None:
    payload = json.dumps(data, ensure_ascii=False, indent=2)
    fd, tmp_path = tempfile.mkstemp(prefix="cms_data_", suffix=".tmp", dir=str(BASE_DIR))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
            tmp_file.write(payload)
        os.replace(tmp_path, DATA_FILE)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def is_valid_time(value: str) -> bool:
    return bool(TIME_RE.match(value))


def time_to_minutes(value: str) -> int:
    hh, mm = value.split(":")
    return int(hh) * 60 + int(mm)


def make_id(prefix: str, text: str = "") -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:24]
    suffix = uuid.uuid4().hex[:6]
    return f"{prefix}-{slug}-{suffix}" if slug else f"{prefix}-{suffix}"


def validate_hours_row(row: Any, index: int | None = None) -> tuple[dict[str, Any] | None, list[str]]:
    label = f"Row {index + 1}" if index is not None else "Opening hours row"
    if not isinstance(row, dict):
        return None, [f"{label}: invalid object."]

    errors: list[str] = []
    row_id = str(row.get("id") or "").strip() or make_id("hrs", str(row.get("day", "")))
    day = str(row.get("day") or "").strip()
    closed = bool(row.get("closed", False))
    open_t = str(row.get("open") or "").strip()
    close_t = str(row.get("close") or "").strip()
    note = str(row.get("note") or "").strip()

    if not day:
        errors.append(f"{label}: day or schedule label is required.")
    if len(day) > 80:
        errors.append(f"{label}: day label must be 80 characters or fewer.")
    if len(note) > 200:
        errors.append(f"{label}: note must be 200 characters or fewer.")

    if closed:
        open_t = ""
        close_t = ""
    else:
        if not open_t:
            errors.append(f"{label} ({day or 'unnamed'}): open time is required (HH:MM, 00:00–23:59).")
        elif not is_valid_time(open_t):
            errors.append(f"{label} ({day or 'unnamed'}): invalid open time '{open_t}'. Use real 24-hour time 00:00–23:59 (fake times like 27:00 are blocked).")

        if not close_t:
            errors.append(f"{label} ({day or 'unnamed'}): close time is required (HH:MM, 00:00–23:59).")
        elif not is_valid_time(close_t):
            errors.append(f"{label} ({day or 'unnamed'}): invalid close time '{close_t}'. Use real 24-hour time 00:00–23:59 (fake times like 27:00 are blocked).")

        if is_valid_time(open_t) and is_valid_time(close_t):
            if time_to_minutes(close_t) <= time_to_minutes(open_t):
                errors.append(f"{label} ({day or 'unnamed'}): closing time ({close_t}) must be after opening time ({open_t}).")

    if errors:
        return None, errors

    return {
        "id": row_id,
        "day": day,
        "open": open_t,
        "close": close_t,
        "closed": closed,
        "note": note,
    }, []


def validate_hours_list(rows: Any) -> tuple[list[dict[str, Any]] | None, list[str]]:
    if not isinstance(rows, list):
        return None, ["opening_hours must be a list."]
    if len(rows) > MAX_HOURS_ROWS:
        return None, [f"Maximum {MAX_HOURS_ROWS} opening hours rows allowed."]
    cleaned: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, row in enumerate(rows):
        item, row_errors = validate_hours_row(row, idx)
        if row_errors:
            errors.extend(row_errors)
        elif item is not None:
            cleaned.append(item)
    if errors:
        return None, errors
    return cleaned, []


def validate_team_card(card: Any, index: int | None = None) -> tuple[dict[str, Any] | None, list[str]]:
    label = f"Card {index + 1}" if index is not None else "Team card"
    if not isinstance(card, dict):
        return None, [f"{label}: invalid object."]

    errors: list[str] = []
    card_id = str(card.get("id") or "").strip() or make_id("doc", str(card.get("name", "")))
    name = str(card.get("name") or "").strip()
    role = str(card.get("role") or "").strip()
    years = str(card.get("years") if card.get("years") is not None else "").strip()
    languages = str(card.get("languages") or "").strip()
    bio = str(card.get("bio") or "").strip()
    photo = str(card.get("photo") or "").strip()

    if not name:
        errors.append(f"{label}: name is required.")
    if len(name) > 100:
        errors.append(f"{label}: name must be 100 characters or fewer.")
    if not role:
        errors.append(f"{label} ({name or 'unnamed'}): role/specialty is required.")
    if len(role) > 120:
        errors.append(f"{label}: role must be 120 characters or fewer.")
    if years and (not years.isdigit() or not (0 <= int(years) <= 80)):
        errors.append(f"{label} ({name or 'unnamed'}): years of experience must be a number between 0 and 80.")
    if len(languages) > 80:
        errors.append(f"{label}: languages field must be 80 characters or fewer.")
    if len(bio) > 500:
        errors.append(f"{label}: bio must be 500 characters or fewer.")
    if photo and (not SAFE_PHOTO_RE.match(photo) or ".." in photo):
        errors.append(f"{label}: photo must be an https:// URL, http:// URL, or local img/... path.")

    if errors:
        return None, errors

    return {
        "id": card_id,
        "name": name,
        "role": role,
        "years": years,
        "languages": languages,
        "bio": bio,
        "photo": photo,
    }, []


def validate_team_list(cards: Any) -> tuple[list[dict[str, Any]] | None, list[str]]:
    if not isinstance(cards, list):
        return None, ["team must be a list."]
    if len(cards) > MAX_TEAM_CARDS:
        return None, [f"Maximum {MAX_TEAM_CARDS} team cards allowed."]
    cleaned: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, card in enumerate(cards):
        item, card_errors = validate_team_card(card, idx)
        if card_errors:
            errors.extend(card_errors)
        elif item is not None:
            cleaned.append(item)
    if errors:
        return None, errors
    return cleaned, []


def validate_service_item(service: Any, index: int | None = None) -> tuple[dict[str, Any] | None, list[str]]:
    label = f"Service {index + 1}" if index is not None else "Service"
    if not isinstance(service, dict):
        return None, [f"{label}: invalid object."]

    errors: list[str] = []
    svc_id = str(service.get("id") or "").strip() or make_id("svc", str(service.get("name", "")))
    name = str(service.get("name") or "").strip()
    audience = str(service.get("audience") or "").strip()
    price = str(service.get("price") or "").strip()
    description = str(service.get("description") or "").strip()
    link = str(service.get("link") or "").strip()

    if not name:
        errors.append(f"{label}: service name is required.")
    if len(name) > 80:
        errors.append(f"{label}: name must be 80 characters or fewer.")
    if not audience:
        errors.append(f"{label} ({name or 'unnamed'}): audience is required (e.g. Adults, Children 0–18).")
    if len(audience) > 80:
        errors.append(f"{label}: audience must be 80 characters or fewer.")
    if len(price) > 60:
        errors.append(f"{label}: price must be 60 characters or fewer.")
    if price and NEGATIVE_PRICE_RE.search(price):
        errors.append(f"{label} ({name or 'unnamed'}): negative price '{price}' is not allowed.")
    if len(description) > 300:
        errors.append(f"{label}: description must be 300 characters or fewer.")
    if link and (not SAFE_LINK_RE.match(link) or ".." in link):
        errors.append(f"{label} ({name or 'unnamed'}): link must be services.html#... or an https:// / http:// URL.")

    if errors:
        return None, errors

    return {
        "id": svc_id,
        "name": name,
        "audience": audience,
        "price": price,
        "description": description,
        "link": link or "services.html",
    }, []


def validate_services_list(services: Any) -> tuple[list[dict[str, Any]] | None, list[str]]:
    if not isinstance(services, list):
        return None, ["services must be a list."]
    if len(services) > MAX_SERVICES:
        return None, [f"Maximum {MAX_SERVICES} services allowed."]
    cleaned: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, service in enumerate(services):
        item, svc_errors = validate_service_item(service, idx)
        if svc_errors:
            errors.extend(svc_errors)
        elif item is not None:
            cleaned.append(item)
    if errors:
        return None, errors
    return cleaned, []


def is_valid_iso_date(value: str) -> bool:
    if not DATE_RE.match(value):
        return False
    try:
        datetime.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def validate_announcement_item(ann: Any, index: int | None = None) -> tuple[dict[str, Any] | None, list[str]]:
    label = f"Announcement {index + 1}" if index is not None else "Announcement"
    if not isinstance(ann, dict):
        return None, [f"{label}: invalid object."]

    errors: list[str] = []
    ann_id = str(ann.get("id") or "").strip() or make_id("ann", str(ann.get("title", "")))
    title = str(ann.get("title") or "").strip()
    date_str = str(ann.get("date") or "").strip()
    summary = str(ann.get("summary") or "").strip()
    link = str(ann.get("link") or "").strip()
    active = bool(ann.get("active", True))

    if not title:
        errors.append(f"{label}: title is required.")
    if len(title) > 100:
        errors.append(f"{label}: title must be 100 characters or fewer.")
    if not date_str:
        errors.append(f"{label} ({title or 'untitled'}): date is required (YYYY-MM-DD).")
    elif not is_valid_iso_date(date_str):
        errors.append(f"{label} ({title or 'untitled'}): invalid date '{date_str}'. Use a real calendar date YYYY-MM-DD.")
    if len(summary) > 300:
        errors.append(f"{label}: summary must be 300 characters or fewer.")
    if link and (not SAFE_ANN_LINK_RE.match(link) or ".." in link):
        errors.append(f"{label} ({title or 'untitled'}): link must be a clinic page (e.g. services.html#lab) or an https:// / http:// URL.")

    if errors:
        return None, errors

    return {
        "id": ann_id,
        "title": title,
        "date": date_str,
        "summary": summary,
        "link": link,
        "active": active,
    }, []


def validate_announcements_list(items: Any) -> tuple[list[dict[str, Any]] | None, list[str]]:
    if not isinstance(items, list):
        return None, ["announcements must be a list."]
    if len(items) > MAX_ANNOUNCEMENTS:
        return None, [f"Maximum {MAX_ANNOUNCEMENTS} announcements allowed."]
    cleaned: list[dict[str, Any]] = []
    errors: list[str] = []
    for idx, item in enumerate(items):
        valid, item_errors = validate_announcement_item(item, idx)
        if item_errors:
            errors.extend(item_errors)
        elif valid is not None:
            cleaned.append(valid)
    if errors:
        return None, errors
    return cleaned, []


def stage_announcement_change(
    staged: dict[str, Any],
    action: str,
    title: str,
    date: str = "",
    summary: str = "",
    link: str = "",
    active: bool = True,
    announcement_id: str = "",
) -> dict[str, Any]:
    """Safely validate and stage a single announcement edit without saving to disk."""
    act = action.strip().lower()
    if act not in {"add", "update", "remove"}:
        return {"ok": False, "errors": [f"Unsupported action '{action}'. Use add, update, or remove."]}

    items = staged["announcements"]
    target_idx = -1
    if announcement_id:
        for i, ann in enumerate(items):
            if ann["id"] == announcement_id:
                target_idx = i
                break
    if target_idx == -1 and title:
        tlow = title.strip().lower()
        for i, ann in enumerate(items):
            if ann["title"].lower() == tlow or tlow in ann["title"].lower() or ann["title"].lower() in tlow:
                target_idx = i
                break

    if act == "remove":
        if target_idx == -1:
            return {"ok": False, "errors": [f"Could not find announcement '{title or announcement_id}' to remove."]}
        removed = items.pop(target_idx)
        return {"ok": True, "summary": f"Staged removing announcement '{removed['title']}'.", "announcement": removed}

    if act == "update":
        if target_idx == -1:
            return {"ok": False, "errors": [f"Could not find announcement '{title or announcement_id}' to update."]}
        existing = items[target_idx]
        candidate = {
            "id": existing["id"],
            "title": title.strip() or existing["title"],
            "date": date.strip() if date.strip() else existing["date"],
            "summary": summary.strip() if summary.strip() else existing["summary"],
            "link": link.strip() if link != "" else existing["link"],
            "active": bool(active),
        }
        cleaned, errs = validate_announcement_item(candidate)
        if errs or cleaned is None:
            return {"ok": False, "errors": errs}
        items[target_idx] = cleaned
        return {"ok": True, "summary": f"Staged updating announcement '{cleaned['title']}'.", "announcement": cleaned}

    if len(items) >= MAX_ANNOUNCEMENTS:
        return {"ok": False, "errors": [f"Maximum {MAX_ANNOUNCEMENTS} announcements allowed."]}
    candidate = {
        "id": make_id("ann", title),
        "title": title.strip(),
        "date": date.strip() or datetime.date.today().isoformat(),
        "summary": summary.strip(),
        "link": link.strip(),
        "active": bool(active),
    }
    cleaned, errs = validate_announcement_item(candidate)
    if errs or cleaned is None:
        return {"ok": False, "errors": errs}
    items.insert(0, cleaned)
    return {"ok": True, "summary": f"Staged adding announcement '{cleaned['title']}'.", "announcement": cleaned}


def stage_service_change(
    staged: dict[str, Any],
    action: str,
    name: str,
    audience: str = "",
    price: str = "",
    description: str = "",
    link: str = "",
    service_id: str = "",
) -> dict[str, Any]:
    """Safely validate and stage a single service edit without saving to disk."""
    act = action.strip().lower()
    if act not in {"add", "update", "remove"}:
        return {"ok": False, "errors": [f"Unsupported action '{action}'. Use add, update, or remove."]}

    services = staged["services"]
    target_idx = -1
    if service_id:
        for i, svc in enumerate(services):
            if svc["id"] == service_id:
                target_idx = i
                break
    if target_idx == -1 and name:
        nlow = name.strip().lower()
        for i, svc in enumerate(services):
            if svc["name"].lower() == nlow or nlow in svc["name"].lower() or svc["name"].lower() in nlow:
                target_idx = i
                break

    if act == "remove":
        if target_idx == -1:
            return {"ok": False, "errors": [f"Could not find service '{name or service_id}' to remove."]}
        removed = services.pop(target_idx)
        return {"ok": True, "summary": f"Staged removing service '{removed['name']}'.", "service": removed}

    if act == "update":
        if target_idx == -1:
            return {"ok": False, "errors": [f"Could not find service '{name or service_id}' to update."]}
        existing = services[target_idx]
        candidate = {
            "id": existing["id"],
            "name": name.strip() or existing["name"],
            "audience": audience.strip() if audience.strip() else existing["audience"],
            "price": price.strip() if price != "" else existing["price"],
            "description": description.strip() if description.strip() else existing["description"],
            "link": link.strip() if link.strip() else existing["link"],
        }
        cleaned, errs = validate_service_item(candidate)
        if errs or cleaned is None:
            return {"ok": False, "errors": errs}
        services[target_idx] = cleaned
        return {"ok": True, "summary": f"Staged updating service '{cleaned['name']}'.", "service": cleaned}

    # act == "add"
    if len(services) >= MAX_SERVICES:
        return {"ok": False, "errors": [f"Maximum {MAX_SERVICES} services allowed."]}
    candidate = {
        "id": make_id("svc", name),
        "name": name.strip(),
        "audience": audience.strip() or "Children and adults",
        "price": price.strip(),
        "description": description.strip(),
        "link": link.strip() or "services.html",
    }
    cleaned, errs = validate_service_item(candidate)
    if errs or cleaned is None:
        return {"ok": False, "errors": errs}
    services.append(cleaned)
    return {"ok": True, "summary": f"Staged adding service '{cleaned['name']}'.", "service": cleaned}


def summarize_diff(before: dict[str, Any], after: dict[str, Any]) -> list[str]:
    changes: list[str] = []

    b_hours = {r["id"]: r for r in before["opening_hours"]}
    a_hours = {r["id"]: r for r in after["opening_hours"]}
    for r in after["opening_hours"]:
        rid = r["id"]
        fmt = "Closed" if r["closed"] else f"{r['open']}–{r['close']}"
        if rid not in b_hours:
            changes.append(f"Opening Hours: Add '{r['day']}' ({fmt})")
        elif b_hours[rid] != r:
            old = b_hours[rid]
            old_fmt = "Closed" if old["closed"] else f"{old['open']}–{old['close']}"
            changes.append(f"Opening Hours: Update '{r['day']}' ({old_fmt} -> {fmt})")
    for rid, r in b_hours.items():
        if rid not in a_hours:
            changes.append(f"Opening Hours: Remove '{r['day']}'")

    b_team = {c["id"]: c for c in before["team"]}
    a_team = {c["id"]: c for c in after["team"]}
    for c in after["team"]:
        cid = c["id"]
        if cid not in b_team:
            changes.append(f"Team Cards: Add '{c['name']}' ({c['role']})")
        elif b_team[cid] != c:
            changes.append(f"Team Cards: Update '{c['name']}' ({c['role']})")
    for cid, c in b_team.items():
        if cid not in a_team:
            changes.append(f"Team Cards: Remove '{c['name']}'")

    b_svc = {s["id"]: s for s in before["services"]}
    a_svc = {s["id"]: s for s in after["services"]}
    for s in after["services"]:
        sid = s["id"]
        price_txt = f" · {s['price']}" if s["price"] else ""
        if sid not in b_svc:
            changes.append(f"Services: Add '{s['name']}' ({s['audience']}{price_txt})")
        elif b_svc[sid] != s:
            old = b_svc[sid]
            old_price = f" · {old['price']}" if old["price"] else ""
            changes.append(f"Services: Update '{s['name']}' ({old['audience']}{old_price} -> {s['audience']}{price_txt})")
    for sid, s in b_svc.items():
        if sid not in a_svc:
            changes.append(f"Services: Remove '{s['name']}'")

    b_ann = {a["id"]: a for a in before["announcements"]}
    a_ann = {a["id"]: a for a in after["announcements"]}
    for a in after["announcements"]:
        aid = a["id"]
        vis = "Published" if a["active"] else "Hidden"
        if aid not in b_ann:
            changes.append(f"Announcements: Add '{a['title']}' ({a['date']} · {vis})")
        elif b_ann[aid] != a:
            changes.append(f"Announcements: Update '{a['title']}' ({a['date']} · {vis})")
    for aid, a in b_ann.items():
        if aid not in a_ann:
            changes.append(f"Announcements: Remove '{a['title']}'")

    return changes


def extract_json_block(text: str) -> dict[str, Any]:
    raw = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
    if fence:
        raw = fence.group(1)
    else:
        start = raw.find("{")
        end = raw.rfind("}")
        if start != -1 and end != -1 and end > start:
            raw = raw[start : end + 1]
    parsed = json.loads(raw)
    if not isinstance(parsed, dict):
        raise ValueError("Model response JSON must be an object.")
    return parsed


def normalize_time_token(hh_str: str, mm_str: str) -> str:
    return f"{int(hh_str):02d}:{mm_str}"


def find_invalid_times_in_prompt(prompt: str) -> list[str]:
    bad: list[str] = []
    for hh_str, mm_str in ANY_TIME_TOKEN_RE.findall(prompt):
        hh = int(hh_str)
        mm = int(mm_str)
        if hh > 23 or mm > 59:
            bad.append(f"{hh_str}:{mm_str}")
    return bad


def offline_propose(prompt: str, current: dict[str, Any]) -> tuple[dict[str, Any] | None, str, list[str]]:
    """Deterministic local plain-English parser for `--offline` mode."""
    p = prompt.strip()
    if not p:
        return None, "", ["Please enter an instruction in plain English."]

    low = p.lower()
    bad_times = find_invalid_times_in_prompt(p)
    if bad_times:
        joined = ", ".join(bad_times)
        return (
            None,
            "",
            [f"Blocked invalid time(s): {joined}. Real 24-hour times must be between 00:00 and 23:59."],
        )

    proposed = copy.deepcopy(current)
    notes: list[str] = []

    # --- Announcements add / update / remove (offline) ---
    if "announcement" in low or any(a["title"].lower() in low for a in proposed["announcements"]):
        date_match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", p)
        date_val = date_match.group(1) if date_match else ""
        if date_val and not is_valid_iso_date(date_val):
            return None, "", [f"Blocked invalid date '{date_val}'. Use a real calendar date YYYY-MM-DD."]

        if re.search(r"\b(remove|delete)\b", low):
            for ann in list(proposed["announcements"]):
                if ann["title"].lower() in low or ann["id"].lower() in low:
                    res = stage_announcement_change(proposed, "remove", ann["title"], announcement_id=ann["id"])
                    if not res["ok"]:
                        return None, "", res["errors"]
                    return proposed, res["summary"], []

        if re.search(r"\b(add|create|new|post|publish)\b", low) and "announcement" in low:
            title_match = re.search(
                r"(?i:add|create|new|post|publish)\s+(?:(?i:an|a)\s+)?(?i:announcement)\s*(?:(?i:called|named|titled)\s+)?['\"]?([^'\";.,]+?)['\"]?(?:\s+(?:on|dated|date)\s+\d{4}-\d{2}-\d{2}|\s+link\s+|\s+summary\s+|$)",
                p,
            )
            title = title_match.group(1).strip() if title_match else "New announcement"
            link_match = re.search(r"\blink\s+(\S+)", p, re.IGNORECASE)
            sum_match = re.search(r"\bsummary\s+([^;]+)", p, re.IGNORECASE)
            active_flag = not bool(re.search(r"\b(hidden|draft|inactive)\b", low))
            res = stage_announcement_change(
                proposed,
                "add",
                title,
                date=date_val or datetime.date.today().isoformat(),
                summary=sum_match.group(1).strip() if sum_match else f"Added via Ask AI: {title}",
                link=link_match.group(1).strip() if link_match else "",
                active=active_flag,
            )
            if not res["ok"]:
                return None, "", res["errors"]
            return proposed, res["summary"], []

        for ann in proposed["announcements"]:
            if ann["title"].lower() in low or ann["id"].lower() in low:
                new_active = ann["active"]
                if re.search(r"\b(hide|unpublish|disable|deactivate|draft)\b", low):
                    new_active = False
                elif re.search(r"\b(show|publish|enable|activate)\b", low):
                    new_active = True
                link_match = re.search(r"\blink\s+(\S+)", p, re.IGNORECASE)
                sum_match = re.search(r"\bsummary\s+([^;]+)", p, re.IGNORECASE)
                new_link = link_match.group(1).strip() if link_match else ann["link"]
                new_sum = sum_match.group(1).strip() if sum_match else ann["summary"]
                if new_active != ann["active"] or date_val or link_match or sum_match:
                    res = stage_announcement_change(
                        proposed,
                        "update",
                        ann["title"],
                        date=date_val or ann["date"],
                        summary=new_sum,
                        link=new_link,
                        active=new_active,
                        announcement_id=ann["id"],
                    )
                    if not res["ok"]:
                        return None, "", res["errors"]
                    return proposed, res["summary"], []

    # --- Services add / update / remove (offline) ---
    if "service" in low or any(s["name"].lower() in low for s in proposed["services"]):
        if re.search(r"\b(remove|delete)\b", low):
            for svc in list(proposed["services"]):
                if svc["name"].lower() in low or svc["id"].lower() in low:
                    res = stage_service_change(proposed, "remove", svc["name"], service_id=svc["id"])
                    if not res["ok"]:
                        return None, "", res["errors"]
                    return proposed, res["summary"], []
        if re.search(r"\b(add|create|new)\b", low) and "service" in low:
            name_match = re.search(
                r"(?i:add|create|new)\s+(?:(?i:a|an)\s+)?(?i:service)\s*(?:(?i:called|named)\s+)?([^,.;]+?)(?:\s+for\s+|\s+price\s+|\s+at\s+\d|$)",
                p,
            )
            svc_name = name_match.group(1).strip(" '\"") if name_match else "New service"
            aud_match = re.search(r"\bfor\s+([^,.;]+?)(?:\s+(?:from|at|price)\b|$)", p, re.IGNORECASE)
            price_match = re.search(r"\bprice\s+(?:to\s+)?(-?[\d,.\s]+(?:som|usd|eur|%)?(?:\s+\w+)?)", p, re.IGNORECASE)
            if not price_match:
                price_match = re.search(r"\b((?:from\s+)?-?\d[\d,.\s]*(?:som|%))", p, re.IGNORECASE)
            audience = aud_match.group(1).strip() if aud_match else "Children and adults"
            price = price_match.group(1).strip() if price_match else ""
            res = stage_service_change(proposed, "add", svc_name, audience=audience, price=price, description=f"Added via Ask AI: {svc_name}")
            if not res["ok"]:
                return None, "", res["errors"]
            return proposed, res["summary"], []
        for svc in proposed["services"]:
            if svc["name"].lower() in low or svc["id"].lower() in low:
                price_match = re.search(r"(?:price|cost)\s+(?:to\s+)?(.+?)(?:\s+for\s+|$)", p, re.IGNORECASE)
                aud_match = re.search(r"\bfor\s+([^,.;]+?)(?:\s+(?:price|cost)\b|$)", p, re.IGNORECASE)
                new_price = price_match.group(1).strip(" .") if price_match else svc["price"]
                new_aud = aud_match.group(1).strip(" .") if aud_match else svc["audience"]
                if new_price != svc["price"] or new_aud != svc["audience"]:
                    res = stage_service_change(proposed, "update", svc["name"], audience=new_aud, price=new_price, service_id=svc["id"])
                    if not res["ok"]:
                        return None, "", res["errors"]
                    return proposed, res["summary"], []

    # --- Remove team member ---
    if re.search(r"\b(remove|delete)\b", low):
        if any(k in low for k in ("hour", "row", "schedule", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "lab", "mon", "sat", "sun")):
            before_len = len(proposed["opening_hours"])
            kept = []
            for row in proposed["opening_hours"]:
                dlow = row["day"].lower()
                tokens = [t for t in re.split(r"[^a-z]+", dlow) if len(t) >= 3]
                if any(t in low for t in tokens) and ("lab" not in dlow or "lab" in low) and ("clinic" not in dlow or "clinic" in low or "weekday" in low or "mon" in low):
                    notes.append(f"Removed opening hours row '{row['day']}'.")
                    continue
                kept.append(row)
            if len(kept) < before_len:
                proposed["opening_hours"] = kept
                return proposed, " ".join(notes), []
        for card in list(proposed["team"]):
            name_low = card["name"].lower()
            parts = [w for w in name_low.split() if len(w) >= 3]
            if name_low in low or any(re.search(r"\b" + re.escape(w) + r"\b", low) for w in parts):
                proposed["team"] = [c for c in proposed["team"] if c["id"] != card["id"]]
                return proposed, f"Proposed removing team card '{card['name']}'.", []
        return None, "", ["Could not match a team member or opening hours row to remove. Mention their name or day clearly."]

    # --- Add team member ---
    if re.search(r"\b(add|create|new)\b", low) and any(k in low for k in ("doctor", "dr.", "dr ", "card", "team", "staff", "specialist", "nurse", "therapist", "pediatrician", "cardiologist", "dentist", "surgeon", "physician")):
        name_match = re.search(
            r"(?i:add|create|new)\s+(?:(?i:doctor|team\s+card|team\s+member|staff)\s+)?(?:(?i:named|called)\s+)?((?:Dr\.?\s+)?[A-Z][A-Za-z\-']+(?:\s+[A-Z][A-Za-z\-']+){0,3})",
            p,
        )
        name = name_match.group(1).strip() if name_match else "Dr. New Specialist"
        name = re.sub(r"^(?:As|To)\s+", "", name).strip()

        role_match = re.search(r"\bas\s+(?:a\s+|an\s+)?([^,.;]+?)(?:\s+with\s+\d+|\s+speaking\b|$)", p, re.IGNORECASE)
        role = role_match.group(1).strip() if role_match else "Medical Specialist"

        years_match = re.search(r"(\d{1,2})\s*(?:\+?\s*)?years?", low)
        years = years_match.group(1) if years_match else ""

        lang_match = re.search(r"(?:speaking|languages?)\s+([a-zA-Z,\s]+?)(?:\.|$)", p, re.IGNORECASE)
        languages = lang_match.group(1).strip().rstrip(",") if lang_match else "en, ru"
        languages = re.sub(r"\band\b", ",", languages, flags=re.IGNORECASE)
        languages = ", ".join(part.strip() for part in languages.split(",") if part.strip())

        new_card = {
            "id": make_id("doc", name),
            "name": name,
            "role": role[:120],
            "years": years,
            "languages": languages[:80],
            "bio": f"Added via Ask AI (offline mode) from prompt: {p[:180]}",
            "photo": "",
        }
        proposed["team"].append(new_card)
        return proposed, f"Proposed adding team card '{new_card['name']}' ({new_card['role']}).", []

    # --- Add or update opening hours ---
    times_found = [normalize_time_token(h, m) for h, m in ANY_TIME_TOKEN_RE.findall(p)]

    if re.search(r"\b(close|closed)\b", low) and any(d in low for d in ("sun", "sat", "mon", "tue", "wed", "thu", "fri", "lab", "clinic", "weekday")):
        matched = False
        for row in proposed["opening_hours"]:
            dlow = row["day"].lower()
            if (
                ("sun" in low and "sun" in dlow)
                or ("sat" in low and "sat" in dlow)
                or ("lab" in low and "lab" in dlow)
                or (("mon" in low or "weekday" in low) and "mon" in dlow and "lab" not in dlow)
            ):
                row["closed"] = True
                row["open"] = ""
                row["close"] = ""
                matched = True
                notes.append(f"Marked '{row['day']}' as Closed.")
        if matched:
            return proposed, " ".join(notes), []

    if times_found:
        if len(times_found) < 2:
            return None, "", ["Please include both an opening and closing time in HH:MM format (e.g., 08:30 to 17:30)."]
        open_t, close_t = times_found[0], times_found[1]
        if time_to_minutes(close_t) <= time_to_minutes(open_t):
            return None, "", [f"Blocked invalid range: closing time ({close_t}) must be after opening time ({open_t})."]

        day_label = None
        if "lab" in low:
            day_label = "Lab"
        elif "sunday" in low or re.search(r"\bsun\b", low):
            day_label = "Sunday"
        elif "saturday" in low or re.search(r"\bsat\b", low):
            day_label = "Saturday"
        elif "weekday" in low or ("mon" in low and "fri" in low) or "monday" in low:
            day_label = "Mon–Fri (Clinic)"
        elif "tue" in low:
            day_label = "Tuesday"
        elif "wed" in low:
            day_label = "Wednesday"
        elif "thu" in low:
            day_label = "Thursday"
        elif "fri" in low:
            day_label = "Friday"

        if re.search(r"\b(add|new|create)\b", low) and day_label:
            new_row = {
                "id": make_id("hrs", day_label),
                "day": day_label if day_label != "Lab" else "Lab tests",
                "open": open_t,
                "close": close_t,
                "closed": False,
                "note": "Added via Ask AI (offline mode)",
            }
            proposed["opening_hours"].append(new_row)
            return proposed, f"Proposed adding opening hours '{new_row['day']}' ({open_t}–{close_t}).", []

        updated = False
        for row in proposed["opening_hours"]:
            dlow = row["day"].lower()
            if (
                (day_label == "Lab" and "lab" in dlow)
                or (day_label == "Sunday" and "sun" in dlow)
                or (day_label == "Saturday" and "sat" in dlow)
                or (day_label == "Mon–Fri (Clinic)" and "mon" in dlow and "lab" not in dlow)
            ):
                row["open"] = open_t
                row["close"] = close_t
                row["closed"] = False
                updated = True
                notes.append(f"Updated '{row['day']}' to {open_t}–{close_t}.")
        if updated:
            return proposed, " ".join(notes), []

        if day_label:
            new_row = {
                "id": make_id("hrs", day_label),
                "day": day_label,
                "open": open_t,
                "close": close_t,
                "closed": False,
                "note": "Added via Ask AI (offline mode)",
            }
            proposed["opening_hours"].append(new_row)
            return proposed, f"Proposed adding opening hours '{day_label}' ({open_t}–{close_t}).", []

    # --- Update team member ---
    for card in proposed["team"]:
        name_low = card["name"].lower()
        parts = [w for w in name_low.split() if len(w) >= 3]
        if name_low in low or any(re.search(r"\b" + re.escape(w) + r"\b", low) for w in parts):
            changed = False
            years_match = re.search(r"(\d{1,2})\s*(?:\+?\s*)?years?", low)
            if years_match:
                card["years"] = years_match.group(1)
                changed = True
                notes.append(f"Set {card['name']}'s experience to {card['years']} years.")
            role_match = re.search(r"\b(?:role|title)\s+(?:to|is)\s+([^,.;]+)", p, re.IGNORECASE)
            if role_match:
                card["role"] = role_match.group(1).strip()[:120]
                changed = True
                notes.append(f"Updated {card['name']}'s role to '{card['role']}'.")
            lang_match = re.search(r"\b(?:languages?|speaking)\s+(?:to\s+)?([a-zA-Z,\s]+?)(?:\.|$)", p, re.IGNORECASE)
            if lang_match:
                langs = re.sub(r"\band\b", ",", lang_match.group(1), flags=re.IGNORECASE)
                card["languages"] = ", ".join(x.strip() for x in langs.split(",") if x.strip())[:80]
                changed = True
                notes.append(f"Updated {card['name']}'s languages to '{card['languages']}'.")
            if changed:
                return proposed, " ".join(notes), []

    return (
        None,
        "",
        [
            "Offline parser could not map that request cleanly. Try examples like: "
            "\"Change Mon-Fri hours to 08:30 to 17:30\", \"Close Sunday\", "
            "\"Add announcement Free flu shot clinic on 2026-11-15\", "
            "\"Hide announcement 30% off all lab tests\", "
            "\"Add service Dermatology for Children and adults price from 2,500 som\", "
            "\"Add Dr. Elena Kim as a Cardiologist with 9 years speaking en, ru\", or \"Remove Madison Smith\"."
        ],
    )


async def run_antigravity_proposal(prompt: str, current: dict[str, Any]) -> tuple[dict[str, Any] | None, str, list[str]]:
    """Call Google Antigravity SDK with model='gemini-2.5-flash' and safe staging tools."""
    try:
        from google.antigravity import Agent, LocalAgentConfig
    except ImportError as exc:
        raise RuntimeError(
            "google-antigravity SDK is not installed. Run `pip install -r requirements.txt` "
            "or start with `python app.py --offline`."
        ) from exc

    staged = copy.deepcopy(current)
    service_events: list[str] = []
    announcement_events: list[str] = []
    tool_errors: list[str] = []

    def propose_service_change(
        action: str,
        name: str,
        audience: str = "",
        price: str = "",
        description: str = "",
        link: str = "",
        service_id: str = "",
    ) -> str:
        """Safely validate and stage a MercyMed service edit for staff preview (does NOT save to disk).

        Args:
            action: One of 'add', 'update', or 'remove'.
            name: Service name (e.g. 'Pediatrics', 'Dermatology').
            audience: Who the service is for (e.g. 'Children 0-18', 'Adults').
            price: Optional price label (e.g. 'from 2,000 som'). Negative amounts are blocked.
            description: Optional short description of the service.
            link: Optional safe link (services.html#... or https://...).
            service_id: Optional existing service id for update/remove.
        """
        result = stage_service_change(
            staged,
            action=action,
            name=name,
            audience=audience,
            price=price,
            description=description,
            link=link,
            service_id=service_id,
        )
        if result["ok"]:
            service_events.append(result["summary"])
        else:
            tool_errors.extend(result["errors"])
        return json.dumps(result, ensure_ascii=False)

    def propose_announcement_change(
        action: str,
        title: str,
        date: str = "",
        summary: str = "",
        link: str = "",
        active: bool = True,
        announcement_id: str = "",
    ) -> str:
        """Safely validate and stage a MercyMed announcement edit for staff preview (does NOT save to disk).

        Args:
            action: One of 'add', 'update', or 'remove'.
            title: Announcement headline (e.g. 'Free flu shot clinic').
            date: Real calendar date in YYYY-MM-DD format. Invalid dates like 2026-13-45 are blocked.
            summary: Optional short announcement text.
            link: Optional safe link (e.g. services.html#lab, booking.html, or https://...).
            active: True to publish on the visitor site, False to keep hidden as a draft.
            announcement_id: Optional existing announcement id for update/remove.
        """
        result = stage_announcement_change(
            staged,
            action=action,
            title=title,
            date=date,
            summary=summary,
            link=link,
            active=active,
            announcement_id=announcement_id,
        )
        if result["ok"]:
            announcement_events.append(result["summary"])
        else:
            tool_errors.extend(result["errors"])
        return json.dumps(result, ensure_ascii=False)

    system_instructions = (
        "You are the MercyMed Staff CMS assistant. You manage ONLY four sections: "
        "`opening_hours`, `team`, `services`, and `announcements`. Based on the staff member's plain-English "
        "request, propose edits for staff preview — nothing is saved until they click Approve & Save.\n"
        "STRICT RULES:\n"
        "1. For ANY add/update/remove on `services`, ALWAYS call `propose_service_change`. "
        "Negative prices and unsafe links are blocked.\n"
        "2. For ANY add/update/remove on `announcements`, ALWAYS call `propose_announcement_change`. "
        "Invalid calendar dates (like 2026-13-45) and unsafe links are blocked.\n"
        "3. Return ONLY a valid JSON object with keys: `summary` (string), `opening_hours` (list), `team` (list), "
        "`services` (list), `announcements` (list). If a tool returned errors, include `error` string explaining them.\n"
        "4. Preserve existing `id` values for unchanged or edited items. Generate short unique IDs for new items.\n"
        "5. Opening hours format: {id, day, open, close, closed, note}. Valid 24h HH:MM (00:00–23:59) with close > open.\n"
        "6. Team card format: {id, name, role, years, languages, bio, photo}.\n"
        "7. Service format: {id, name, audience, price, description, link}.\n"
        "8. Announcement format: {id, title, date, summary, link, active}.\n"
        "9. Do not remove items the user did not ask to remove."
    )

    config = LocalAgentConfig(
        model=MODEL_NAME,
        system_instructions=system_instructions,
        tools=[propose_service_change, propose_announcement_change],
    )

    user_message = (
        f"CURRENT_CMS_DATA:\n{json.dumps(current, ensure_ascii=False, indent=2)}\n\n"
        f"STAFF_REQUEST:\n{prompt}\n\n"
        "Use the safe staging tools for service/announcement edits, then respond with JSON only."
    )

    async with Agent(config) as agent:
        response = await agent.chat(user_message)
        raw_text = await response.text()

    all_events = service_events + announcement_events
    if tool_errors and not all_events:
        return None, "", tool_errors

    parsed = extract_json_block(raw_text)
    if parsed.get("error"):
        return None, "", [str(parsed["error"])]

    summary = str(parsed.get("summary") or (" ".join(all_events) if all_events else "Proposed updates generated by Gemini 2.5 Flash."))
    candidate = {
        "opening_hours": parsed.get("opening_hours", staged["opening_hours"]),
        "team": parsed.get("team", staged["team"]),
        "services": staged["services"] if service_events else parsed.get("services", staged["services"]),
        "announcements": staged["announcements"] if announcement_events else parsed.get("announcements", staged["announcements"]),
    }
    return candidate, summary, []


def build_validated_proposal(prompt: str, current: dict[str, Any]) -> tuple[dict[str, Any] | None, list[str]]:
    if OFFLINE_MODE:
        candidate, summary, errors = offline_propose(prompt, current)
        source = "offline-parser"
    else:
        bad_times = find_invalid_times_in_prompt(prompt)
        if bad_times:
            joined = ", ".join(bad_times)
            return None, [f"Blocked invalid time(s): {joined}. Real 24-hour times must be between 00:00 and 23:59."]
        candidate, summary, errors = asyncio.run(run_antigravity_proposal(prompt, current))
        source = f"antigravity-sdk:{MODEL_NAME}"

    if errors or candidate is None:
        return None, errors or ["No proposal generated."]

    valid_hours, h_errors = validate_hours_list(candidate.get("opening_hours"))
    valid_team, t_errors = validate_team_list(candidate.get("team"))
    valid_services, s_errors = validate_services_list(candidate.get("services"))
    valid_announcements, a_errors = validate_announcements_list(candidate.get("announcements"))
    all_errors = h_errors + t_errors + s_errors + a_errors
    if all_errors or valid_hours is None or valid_team is None or valid_services is None or valid_announcements is None:
        return None, all_errors

    cleaned = {
        "opening_hours": valid_hours,
        "team": valid_team,
        "services": valid_services,
        "announcements": valid_announcements,
    }
    diff = summarize_diff(current, cleaned)
    if not diff:
        return None, ["No changes detected compared with the current saved content."]

    proposal = {
        "id": make_id("prop"),
        "prompt": prompt,
        "summary": summary,
        "source": source,
        "model": MODEL_NAME,
        "changes": diff,
        "data": cleaned,
    }
    return proposal, []


class CMSRequestHandler(BaseHTTPRequestHandler):
    server_version = "MercyMedCMS/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        sys.stderr.write(f"[CMS] {self.address_string()} - {format % args}\n")

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> tuple[dict[str, Any] | None, str | None]:
        length_str = self.headers.get("Content-Length", "0")
        try:
            length = int(length_str)
        except ValueError:
            return None, "Invalid Content-Length header."
        if length < 0 or length > MAX_BODY_BYTES:
            return None, "Request payload too large."
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None, "Body must be valid JSON."
        if not isinstance(data, dict):
            return None, "JSON body must be an object."
        return data, None

    def serve_static(self, req_path: str) -> None:
        rel = unquote(req_path).lstrip("/")
        if rel == "":
            rel = "cms.html"
        target = (BASE_DIR / rel).resolve()
        try:
            target.relative_to(BASE_DIR)
        except ValueError:
            self.send_json(HTTPStatus.FORBIDDEN, {"error": "Forbidden path."})
            return

        if not target.exists() or not target.is_file():
            self.send_json(HTTPStatus.NOT_FOUND, {"error": f"Not found: /{rel}"})
            return

        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        elif target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".webp":
            mime = "image/webp"
        elif target.suffix == ".woff2":
            mime = "font/woff2"
        elif target.suffix == ".svg":
            mime = "image/svg+xml"
        elif mime is None:
            mime = "application/octet-stream"

        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        if target.suffix in {".html", ".css"}:
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self.send_json(
                HTTPStatus.OK,
                {
                    "status": "ok",
                    "mode": "offline" if OFFLINE_MODE else "live",
                    "model": MODEL_NAME,
                    "api_key_set": bool(os.environ.get("GEMINI_API_KEY")),
                },
            )
            return

        if path == "/api/data":
            with STATE_LOCK:
                data = load_data()
                latest_proposal = next(reversed(PENDING_PROPOSALS.values()), None)
            self.send_json(
                HTTPStatus.OK,
                {
                    "opening_hours": data["opening_hours"],
                    "team": data["team"],
                    "services": data["services"],
                    "announcements": data["announcements"],
                    "mode": "offline" if OFFLINE_MODE else "live",
                    "model": MODEL_NAME,
                    "pending_proposal": latest_proposal,
                },
            )
            return

        self.serve_static(path)

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        body, err = self.read_json_body()
        if err or body is None:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid body."})
            return

        if path == "/api/hours":
            cleaned, errors = validate_hours_list(body.get("opening_hours"))
            if errors or cleaned is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                data["opening_hours"] = cleaned
                save_data(data)
            self.send_json(HTTPStatus.OK, {"opening_hours": cleaned, "tokens_used": 0})
            return

        if path == "/api/team":
            cleaned, errors = validate_team_list(body.get("team"))
            if errors or cleaned is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                data["team"] = cleaned
                save_data(data)
            self.send_json(HTTPStatus.OK, {"team": cleaned, "tokens_used": 0})
            return

        if path == "/api/services":
            cleaned, errors = validate_services_list(body.get("services"))
            if errors or cleaned is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                data["services"] = cleaned
                save_data(data)
            self.send_json(HTTPStatus.OK, {"services": cleaned, "tokens_used": 0})
            return

        if path == "/api/announcements":
            cleaned, errors = validate_announcements_list(body.get("announcements"))
            if errors or cleaned is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                data["announcements"] = cleaned
                save_data(data)
            self.send_json(HTTPStatus.OK, {"announcements": cleaned, "tokens_used": 0})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown endpoint."})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        body, err = self.read_json_body()
        if err or body is None:
            self.send_json(HTTPStatus.BAD_REQUEST, {"error": err or "Invalid body."})
            return

        if path == "/api/hours":
            item, errors = validate_hours_row(body)
            if errors or item is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                if len(data["opening_hours"]) >= MAX_HOURS_ROWS:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"errors": [f"Maximum {MAX_HOURS_ROWS} rows allowed."]})
                    return
                data["opening_hours"].append(item)
                save_data(data)
            self.send_json(HTTPStatus.CREATED, {"row": item, "opening_hours": data["opening_hours"], "tokens_used": 0})
            return

        if path == "/api/team":
            item, errors = validate_team_card(body)
            if errors or item is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                if len(data["team"]) >= MAX_TEAM_CARDS:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"errors": [f"Maximum {MAX_TEAM_CARDS} team cards allowed."]})
                    return
                data["team"].append(item)
                save_data(data)
            self.send_json(HTTPStatus.CREATED, {"card": item, "team": data["team"], "tokens_used": 0})
            return

        if path == "/api/services":
            item, errors = validate_service_item(body)
            if errors or item is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                if len(data["services"]) >= MAX_SERVICES:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"errors": [f"Maximum {MAX_SERVICES} services allowed."]})
                    return
                data["services"].append(item)
                save_data(data)
            self.send_json(HTTPStatus.CREATED, {"service": item, "services": data["services"], "tokens_used": 0})
            return

        if path == "/api/announcements":
            item, errors = validate_announcement_item(body)
            if errors or item is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                data = load_data()
                if len(data["announcements"]) >= MAX_ANNOUNCEMENTS:
                    self.send_json(HTTPStatus.BAD_REQUEST, {"errors": [f"Maximum {MAX_ANNOUNCEMENTS} announcements allowed."]})
                    return
                data["announcements"].insert(0, item)
                save_data(data)
            self.send_json(HTTPStatus.CREATED, {"announcement": item, "announcements": data["announcements"], "tokens_used": 0})
            return

        if path == "/api/ai/propose":
            prompt = str(body.get("prompt") or "").strip()
            if not prompt:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": ["Please enter a plain-English request."]})
                return
            with STATE_LOCK:
                current = copy.deepcopy(load_data())
            try:
                proposal, errors = build_validated_proposal(prompt, current)
            except Exception as exc:
                self.send_json(
                    HTTPStatus.BAD_GATEWAY,
                    {"errors": [f"AI proposal failed: {exc}"]},
                )
                return
            if errors or proposal is None:
                self.send_json(HTTPStatus.BAD_REQUEST, {"errors": errors})
                return
            with STATE_LOCK:
                PENDING_PROPOSALS.clear()
                PENDING_PROPOSALS[proposal["id"]] = proposal
            self.send_json(HTTPStatus.OK, {"proposal": proposal})
            return

        if path == "/api/ai/approve":
            proposal_id = str(body.get("proposal_id") or "").strip()
            with STATE_LOCK:
                proposal = PENDING_PROPOSALS.get(proposal_id)
                if not proposal:
                    self.send_json(HTTPStatus.NOT_FOUND, {"errors": ["No matching pending proposal found."]})
                    return
                save_data(proposal["data"])
                PENDING_PROPOSALS.pop(proposal_id, None)
                saved = copy.deepcopy(proposal["data"])
            self.send_json(
                HTTPStatus.OK,
                {
                    "status": "approved",
                    "opening_hours": saved["opening_hours"],
                    "team": saved["team"],
                    "services": saved["services"],
                    "announcements": saved["announcements"],
                    "summary": proposal["summary"],
                },
            )
            return

        if path == "/api/ai/discard":
            proposal_id = str(body.get("proposal_id") or "").strip()
            with STATE_LOCK:
                if proposal_id:
                    PENDING_PROPOSALS.pop(proposal_id, None)
                else:
                    PENDING_PROPOSALS.clear()
            self.send_json(HTTPStatus.OK, {"status": "discarded"})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown endpoint."})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/hours/"):
            row_id = unquote(path.removeprefix("/api/hours/")).strip()
            with STATE_LOCK:
                data = load_data()
                updated = [r for r in data["opening_hours"] if r["id"] != row_id]
                if len(updated) == len(data["opening_hours"]):
                    self.send_json(HTTPStatus.NOT_FOUND, {"errors": ["Opening hours row not found."]})
                    return
                data["opening_hours"] = updated
                save_data(data)
            self.send_json(HTTPStatus.OK, {"opening_hours": updated, "tokens_used": 0})
            return

        if path.startswith("/api/team/"):
            card_id = unquote(path.removeprefix("/api/team/")).strip()
            with STATE_LOCK:
                data = load_data()
                updated = [c for c in data["team"] if c["id"] != card_id]
                if len(updated) == len(data["team"]):
                    self.send_json(HTTPStatus.NOT_FOUND, {"errors": ["Team card not found."]})
                    return
                data["team"] = updated
                save_data(data)
            self.send_json(HTTPStatus.OK, {"team": updated, "tokens_used": 0})
            return

        if path.startswith("/api/services/"):
            svc_id = unquote(path.removeprefix("/api/services/")).strip()
            with STATE_LOCK:
                data = load_data()
                updated = [s for s in data["services"] if s["id"] != svc_id]
                if len(updated) == len(data["services"]):
                    self.send_json(HTTPStatus.NOT_FOUND, {"errors": ["Service not found."]})
                    return
                data["services"] = updated
                save_data(data)
            self.send_json(HTTPStatus.OK, {"services": updated, "tokens_used": 0})
            return

        if path.startswith("/api/announcements/"):
            ann_id = unquote(path.removeprefix("/api/announcements/")).strip()
            with STATE_LOCK:
                data = load_data()
                updated = [a for a in data["announcements"] if a["id"] != ann_id]
                if len(updated) == len(data["announcements"]):
                    self.send_json(HTTPStatus.NOT_FOUND, {"errors": ["Announcement not found."]})
                    return
                data["announcements"] = updated
                save_data(data)
            self.send_json(HTTPStatus.OK, {"announcements": updated, "tokens_used": 0})
            return

        self.send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown endpoint."})


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="MercyMed Staff CMS server")
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Run with the built-in offline parser (no API key or external calls required).",
    )
    return parser.parse_args()


def main() -> None:
    global OFFLINE_MODE
    args = parse_args()
    OFFLINE_MODE = args.offline

    host = "0.0.0.0"
    port = int(os.environ.get("PORT", 8000))
    mode_label = "OFFLINE (local rule parser)" if OFFLINE_MODE else f"LIVE (Antigravity SDK, model={MODEL_NAME})"

    server = ThreadingHTTPServer((host, port), CMSRequestHandler)
    print(f"MercyMed Staff CMS listening on http://{host}:{port} [{mode_label}]")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down MercyMed Staff CMS...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
