from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.catalog import upsert_example_version
from app.db import get_session_factory

CATALOG_APPS_DIR = Path(__file__).resolve().parent / "catalog_apps"


@dataclass(frozen=True)
class SeedExample:
    slug: str
    name: str
    summary: str
    category: str
    sort_order: int
    version: str
    manifest: dict[str, Any]
    html: str
    sample_data: dict[str, Any]


def _load_catalog_app(
    *,
    slug: str,
    summary: str,
    category: str,
    sort_order: int,
    version: str = "1.0.0",
) -> SeedExample:
    app_dir = CATALOG_APPS_DIR / slug
    manifest = json.loads((app_dir / "manifest.json").read_text(encoding="utf-8"))
    html = (app_dir / "index.html").read_text(encoding="utf-8")
    sample_data = json.loads((app_dir / "sample_data.json").read_text(encoding="utf-8"))
    return SeedExample(
        slug=slug,
        name=str(manifest["name"]),
        summary=summary,
        category=category,
        sort_order=sort_order,
        version=version,
        manifest=manifest,
        html=html,
        sample_data=sample_data,
    )


WEEK_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Weekly Planner</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f6f7fb;
      --surface: #ffffff;
      --ink: #171a21;
      --muted: #5a6275;
      --border: #d9deea;
      --accent: #3d5afe;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0f1219;
        --surface: #171c26;
        --ink: #eef2ff;
        --muted: #98a2b8;
        --border: #2a3244;
        --accent: #7a91ff;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--ink);
      padding: 16px;
    }
    main { max-width: 720px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; }
    h1 { margin: 0 0 8px; font-size: 1.4rem; }
    .meta { margin: 0 0 14px; color: var(--muted); font-size: 0.92rem; }
    .days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; margin-bottom: 14px; }
    .days button { min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--ink); cursor: pointer; font-weight: 600; }
    .days button[aria-pressed="true"] { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    ul { list-style: none; padding: 0; margin: 0 0 14px; display: grid; gap: 8px; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; }
    label { display: flex; align-items: center; gap: 10px; min-height: 44px; flex: 1; cursor: pointer; }
    .add-row { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="text"] { flex: 1 1 200px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: var(--ink); }
    button.primary { min-height: 44px; padding: 0 16px; border-radius: 10px; border: 0; background: var(--accent); color: #ffffff; font-weight: 600; cursor: pointer; }
    button.remove { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--muted); cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Weekly Planner</h1>
    <p id="status" class="meta" role="status">Ready</p>
    <div id="days" class="days" role="group" aria-label="Days"></div>
    <ul id="list" aria-label="Tasks"></ul>
    <p id="empty" class="meta" hidden>No tasks for this day yet.</p>
    <div id="form" class="add-row">
      <input id="title" type="text" maxlength="160" placeholder="Add a task" aria-label="Add a task">
      <button id="add-btn" class="primary" type="button">Add</button>
    </div>
  </main>
  <script>
    const STORAGE_KEY = "airoppean.example.week.v1";
    const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
    const INITIAL = {
      day: 0,
      items: [
        { id: "walk", title: "Morning walk", day: 0, done: true },
        { id: "call", title: "Call family", day: 0, done: false },
        { id: "tickets", title: "Book train tickets", day: 2, done: false }
      ]
    };
    let state = structuredClone(INITIAL);
    const daysEl = document.querySelector("#days");
    const listEl = document.querySelector("#list");
    const emptyEl = document.querySelector("#empty");
    const statusEl = document.querySelector("#status");
    const titleEl = document.querySelector("#title");

    async function loadState() {
      try {
        if (window.projectData) {
          const saved = await window.projectData.read();
          if (saved && Array.isArray(saved.items)) state = saved;
        } else {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) state = JSON.parse(raw);
        }
      } catch {
        statusEl.textContent = "Using default sample tasks.";
      }
      render();
    }

    async function saveState() {
      try {
        if (window.projectData) {
          await window.projectData.save(state);
          statusEl.textContent = "Saved to workspace.";
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          statusEl.textContent = "Saved in browser.";
        }
      } catch {
        statusEl.textContent = "Could not save changes.";
      }
    }

    function render() {
      daysEl.replaceChildren();
      DAYS.forEach((label, index) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        btn.setAttribute("aria-pressed", String(index === state.day));
        btn.onclick = () => { state.day = index; saveState(); render(); };
        daysEl.append(btn);
      });

      const visible = state.items.filter(item => item.day === state.day);
      listEl.replaceChildren();
      emptyEl.hidden = visible.length > 0;
      for (const item of visible) {
        const li = document.createElement("li");
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = Boolean(item.done);
        box.onchange = () => { item.done = box.checked; saveState(); };
        const text = document.createElement("span");
        text.textContent = item.title;
        label.append(box, text);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Delete " + item.title);
        remove.onclick = () => {
          state.items = state.items.filter(entry => entry.id !== item.id);
          saveState();
          render();
        };
        li.append(label, remove);
        listEl.append(li);
      }
    }

    function addTask() {
      const title = titleEl.value.trim();
      if (!title) return;
      state.items.push({ id: "t-" + Date.now(), title, day: state.day, done: false });
      titleEl.value = "";
      saveState();
      render();
    }
    document.querySelector("#add-btn").onclick = addTask;
    titleEl.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); addTask(); }
    });
    loadState();
  </script>
</body>
</html>
"""

SHOP_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Shopping List</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #faf7f2;
      --surface: #ffffff;
      --ink: #1e1915;
      --muted: #6c6158;
      --border: #e5dcd1;
      --accent: #d96b27;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #141210;
        --surface: #1e1a17;
        --ink: #f7efe8;
        --muted: #b0a296;
        --border: #362f29;
        --accent: #f08a49;
      }
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); padding: 16px; }
    main { max-width: 720px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; }
    h1 { margin: 0 0 8px; font-size: 1.4rem; }
    .meta { margin: 0 0 14px; color: var(--muted); font-size: 0.92rem; }
    ul { list-style: none; padding: 0; margin: 0 0 14px; display: grid; gap: 8px; }
    li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 10px; }
    label { display: flex; align-items: center; gap: 10px; min-height: 44px; flex: 1; cursor: pointer; }
    .add-row { display: flex; gap: 8px; flex-wrap: wrap; }
    select, input[type="text"] { min-height: 44px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: var(--ink); }
    input[type="text"] { flex: 1 1 180px; }
    button.primary { min-height: 44px; padding: 0 16px; border-radius: 10px; border: 0; background: var(--accent); color: #ffffff; font-weight: 600; cursor: pointer; }
    button.remove { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--muted); cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Shopping List</h1>
    <p id="status" class="meta" role="status">Ready</p>
    <ul id="list" aria-label="Shopping items"></ul>
    <p id="empty" class="meta" hidden>Basket is empty. Add an item below.</p>
    <div id="form" class="add-row">
      <select id="category" aria-label="Category">
        <option value="produce">Fruit &amp; veg</option>
        <option value="bakery">Bakery</option>
        <option value="other">Other</option>
      </select>
      <input id="title" type="text" maxlength="160" placeholder="Add an item" aria-label="Add an item">
      <button id="add-btn" class="primary" type="button">Add</button>
    </div>
  </main>
  <script>
    const STORAGE_KEY = "airoppean.example.shop.v1";
    const INITIAL = {
      items: [
        { id: "apples", title: "Green apples", category: "produce", done: false },
        { id: "bread", title: "Sourdough bread", category: "bakery", done: true },
        { id: "coffee", title: "Coffee beans", category: "other", done: false }
      ]
    };
    let state = structuredClone(INITIAL);
    const listEl = document.querySelector("#list");
    const emptyEl = document.querySelector("#empty");
    const statusEl = document.querySelector("#status");
    const titleEl = document.querySelector("#title");
    const categoryEl = document.querySelector("#category");

    async function loadState() {
      try {
        if (window.projectData) {
          const saved = await window.projectData.read();
          if (saved && Array.isArray(saved.items)) state = saved;
        } else {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) state = JSON.parse(raw);
        }
      } catch {
        statusEl.textContent = "Using default shopping list.";
      }
      render();
    }

    async function saveState() {
      try {
        if (window.projectData) {
          await window.projectData.save(state);
          statusEl.textContent = "Saved to workspace.";
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          statusEl.textContent = "Saved in browser.";
        }
      } catch {
        statusEl.textContent = "Could not save changes.";
      }
    }

    function render() {
      listEl.replaceChildren();
      emptyEl.hidden = state.items.length > 0;
      for (const item of state.items) {
        const li = document.createElement("li");
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = Boolean(item.done);
        box.onchange = () => { item.done = box.checked; saveState(); };
        const text = document.createElement("span");
        text.textContent = item.title + " (" + item.category + ")";
        label.append(box, text);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Delete " + item.title);
        remove.onclick = () => {
          state.items = state.items.filter(entry => entry.id !== item.id);
          saveState();
          render();
        };
        li.append(label, remove);
        listEl.append(li);
      }
    }

    function addShopItem() {
      const title = titleEl.value.trim();
      if (!title) return;
      state.items.push({ id: "s-" + Date.now(), title, category: categoryEl.value, done: false });
      titleEl.value = "";
      saveState();
      render();
    }
    document.querySelector("#add-btn").onclick = addShopItem;
    titleEl.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); addShopItem(); }
    });
    loadState();
  </script>
</body>
</html>
"""

HABITS_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Daily Habits</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f3faf6;
      --surface: #ffffff;
      --ink: #132019;
      --muted: #4f675b;
      --border: #d2e6da;
      --accent: #1b8a5a;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0e1612;
        --surface: #15211b;
        --ink: #eaf7f0;
        --muted: #93b2a1;
        --border: #253b30;
        --accent: #32b47c;
      }
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); padding: 16px; }
    main { max-width: 720px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; }
    h1 { margin: 0 0 8px; font-size: 1.4rem; }
    .meta { margin: 0 0 14px; color: var(--muted); font-size: 0.92rem; }
    .habit { border: 1px solid var(--border); border-radius: 10px; padding: 10px; margin-bottom: 10px; }
    .habit-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
    .checks { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
    .checks button { min-height: 44px; border-radius: 999px; border: 1px solid var(--border); background: transparent; color: var(--ink); cursor: pointer; font-weight: 600; }
    .checks button[aria-pressed="true"] { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    .add-row { display: flex; gap: 8px; flex-wrap: wrap; }
    input[type="text"] { flex: 1 1 200px; min-height: 44px; padding: 8px 12px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); color: var(--ink); }
    button.primary { min-height: 44px; padding: 0 16px; border-radius: 10px; border: 0; background: var(--accent); color: #ffffff; font-weight: 600; cursor: pointer; }
    button.remove { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid var(--border); background: transparent; color: var(--muted); cursor: pointer; }
  </style>
</head>
<body>
  <main>
    <h1>Daily Habits</h1>
    <p id="status" class="meta" role="status">Ready</p>
    <div id="list"></div>
    <p id="empty" class="meta" hidden>Add a habit below to start tracking.</p>
    <div id="form" class="add-row">
      <input id="title" type="text" maxlength="160" placeholder="New habit" aria-label="New habit">
      <button id="add-btn" class="primary" type="button">Add</button>
    </div>
  </main>
  <script>
    const STORAGE_KEY = "airoppean.example.habits.v1";
    const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
    const INITIAL = {
      habits: [
        { id: "read", title: "Read for 20 minutes", checks: [0, 1, 3, 4] },
        { id: "stretch", title: "Stretch after waking up", checks: [0, 2, 3] }
      ]
    };
    let state = structuredClone(INITIAL);
    const listEl = document.querySelector("#list");
    const emptyEl = document.querySelector("#empty");
    const statusEl = document.querySelector("#status");
    const titleEl = document.querySelector("#title");

    async function loadState() {
      try {
        if (window.projectData) {
          const saved = await window.projectData.read();
          if (saved && Array.isArray(saved.habits)) state = saved;
        } else {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) state = JSON.parse(raw);
        }
      } catch {
        statusEl.textContent = "Using default habits.";
      }
      render();
    }

    async function saveState() {
      try {
        if (window.projectData) {
          await window.projectData.save(state);
          statusEl.textContent = "Saved to workspace.";
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          statusEl.textContent = "Saved in browser.";
        }
      } catch {
        statusEl.textContent = "Could not save changes.";
      }
    }

    function render() {
      listEl.replaceChildren();
      emptyEl.hidden = state.habits.length > 0;
      for (const habit of state.habits) {
        const card = document.createElement("section");
        card.className = "habit";
        const head = document.createElement("div");
        head.className = "habit-head";
        const title = document.createElement("strong");
        title.textContent = habit.title;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove";
        remove.textContent = "×";
        remove.setAttribute("aria-label", "Delete " + habit.title);
        remove.onclick = () => {
          state.habits = state.habits.filter(entry => entry.id !== habit.id);
          saveState();
          render();
        };
        head.append(title, remove);

        const checks = document.createElement("div");
        checks.className = "checks";
        DAYS.forEach((label, index) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = label;
          btn.setAttribute("aria-pressed", String(habit.checks.includes(index)));
          btn.onclick = () => {
            if (habit.checks.includes(index)) {
              habit.checks = habit.checks.filter(day => day !== index);
            } else {
              habit.checks.push(index);
            }
            saveState();
            render();
          };
          checks.append(btn);
        });
        card.append(head, checks);
        listEl.append(card);
      }
    }

    function addHabit() {
      const title = titleEl.value.trim();
      if (!title) return;
      state.habits.push({ id: "h-" + Date.now(), title, checks: [] });
      titleEl.value = "";
      saveState();
      render();
    }
    document.querySelector("#add-btn").onclick = addHabit;
    titleEl.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); addHabit(); }
    });
    loadState();
  </script>
</body>
</html>
"""


SEED_EXAMPLES: tuple[SeedExample, ...] = (
    SeedExample(
        slug="week",
        name="Weekly Planner",
        summary="Plan tasks across Monday through Sunday with daily counters and offline persistence.",
        category="template",
        sort_order=1,
        version="1.0.0",
        manifest={
            "schemaVersion": 1,
            "id": "week",
            "name": "Weekly Planner",
            "entry": "index.html",
            "dataSchema": "json-v1",
        },
        html=WEEK_HTML,
        sample_data={
            "day": 0,
            "items": [
                {"id": "walk", "title": "Morning walk", "day": 0, "done": True},
                {"id": "call", "title": "Call family", "day": 0, "done": False},
                {"id": "tickets", "title": "Book train tickets", "day": 2, "done": False},
            ],
        },
    ),
    SeedExample(
        slug="shop",
        name="Shopping List",
        summary="Group groceries by category, check off items, and keep changes offline.",
        category="template",
        sort_order=2,
        version="1.0.0",
        manifest={
            "schemaVersion": 1,
            "id": "shop",
            "name": "Shopping List",
            "entry": "index.html",
            "dataSchema": "json-v1",
        },
        html=SHOP_HTML,
        sample_data={
            "items": [
                {"id": "apples", "title": "Green apples", "category": "produce", "done": False},
                {"id": "bread", "title": "Sourdough bread", "category": "bakery", "done": True},
                {"id": "coffee", "title": "Coffee beans", "category": "other", "done": False},
            ]
        },
    ),
    SeedExample(
        slug="habits",
        name="Daily Habits",
        summary="Track recurring weekly habits with seven daily check buttons.",
        category="template",
        sort_order=3,
        version="1.0.0",
        manifest={
            "schemaVersion": 1,
            "id": "habits",
            "name": "Daily Habits",
            "entry": "index.html",
            "dataSchema": "json-v1",
        },
        html=HABITS_HTML,
        sample_data={
            "habits": [
                {"id": "read", "title": "Read for 20 minutes", "checks": [0, 1, 3, 4]},
                {"id": "stretch", "title": "Stretch after waking up", "checks": [0, 2, 3]},
            ]
        },
    ),
    _load_catalog_app(
        slug="workspace-guide",
        summary="Interactive explorer for the flat AIroppean workspace folder, AGENTS.md rules, and app ID validation.",
        category="learning",
        sort_order=10,
    ),
    _load_catalog_app(
        slug="safe-updates",
        summary="Interactive sandbox lab showing how HTML redesigns preserve data/<id>.json and how CSP isolation works.",
        category="learning",
        sort_order=20,
    ),
    _load_catalog_app(
        slug="study-deck",
        summary="Offline flashcard deck with flip study mode, mastery ring, topic filters, and card editor.",
        category="template",
        sort_order=110,
    ),
    _load_catalog_app(
        slug="trip-budget",
        summary="Travel expense tracker with budget cap, stacked SVG category breakdown, currency switch, and over-budget alerts.",
        category="template",
        sort_order=120,
    ),
    _load_catalog_app(
        slug="packing-list",
        summary="Categorized travel packing checklist with readiness progress, quantities, and one-tap trip presets.",
        category="template",
        sort_order=130,
    ),
    _load_catalog_app(
        slug="focus-timer",
        summary="Deep-work countdown timer with circular SVG dial, break presets, daily goal bar, and session log.",
        category="template",
        sort_order=140,
    ),
    _load_catalog_app(
        slug="media-shelf",
        summary="Personal watch and read log for books, films, articles, and podcasts with ratings, status filters, and notes.",
        category="template",
        sort_order=150,
    ),
)


def seed_catalog(db: Session) -> int:
    for item in SEED_EXAMPLES:
        upsert_example_version(
            db,
            slug=item.slug,
            name=item.name,
            summary=item.summary,
            category=item.category,
            sort_order=item.sort_order,
            version=item.version,
            manifest=item.manifest,
            html=item.html,
            sample_data=item.sample_data,
            is_published=True,
            make_current=True,
        )
    db.commit()
    return len(SEED_EXAMPLES)


def main() -> None:
    session_factory = get_session_factory()
    with session_factory() as db:
        count = seed_catalog(db)
    print(f"Seeded {count} published catalog examples.")


if __name__ == "__main__":
    main()
