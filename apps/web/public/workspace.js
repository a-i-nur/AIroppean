const key = "airoppean.guest.workspace.v1";
const legacyKey = "airoppean.guest.tasks.v1";
const categories = ["produce", "bakery", "other"];
const days = [0, 1, 2, 3, 4, 5, 6];
const $ = selector => document.querySelector(selector);

function initial() {
  return {
    app: "week", day: 0, tutorial: true,
    week: [
      { sample: "walk", day: 0, done: true },
      { sample: "call", day: 0, done: false },
      { sample: "book", day: 0, done: false },
      { sample: "flowers", day: 1, done: false },
      { sample: "swim", day: 3, done: false },
      { sample: "park", day: 5, done: false },
    ],
    shop: [
      { sample: "apples", category: "produce", done: false },
      { sample: "bread", category: "bakery", done: true },
      { sample: "coffee", category: "other", done: false },
    ],
    habits: [
      { sample: "read", checks: [0, 1, 3, 4] },
      { sample: "stretch", checks: [0, 2, 3] },
    ],
  };
}

function load() {
  const saved = JSON.parse(localStorage.getItem(key));
  if (saved) {
    if (!days.includes(saved.day) || !["week", "shop", "habits"].includes(saved.app) ||
        ![saved.week, saved.shop, saved.habits].every(list => Array.isArray(list) &&
          list.every(item => typeof item?.title === "string" || typeof item?.sample === "string")) ||
        !saved.habits.every(item => Array.isArray(item.checks))) throw new Error("Invalid guest data");
    // A previous release stored only the three app IDs. Keep this field compatible.
    saved.tutorial ??= true;
    return saved;
  }
  const state = initial();
  // Keep the original guest list together on Monday, including an intentionally empty list.
  const legacy = JSON.parse(localStorage.getItem(legacyKey));
  if (Array.isArray(legacy)) {
    state.week = legacy.map(({ title, sample, done }) => ({ title, sample, done, day: 0 }));
  }
  return state;
}

function element(tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

export function setupWorkspace(t, onSelectGuest) {
  const items = $("#items");
  const input = $("#title");
  const category = $("#category");
  const tools = document.querySelectorAll("[data-tool]");
  let state;
  let temporary = false;
  function restore() {
    try {
      state = load();
      temporary = false;
    } catch {
      state = initial();
      temporary = true;
    }
  }
  restore();
  window.addEventListener("storage", event => {
    if (event.key !== key && event.key !== null) return;
    const { app, day, tutorial } = state;
    restore();
    // Refresh records without moving the visitor away from their current view.
    state.app = app;
    state.day = day;
    state.tutorial = tutorial;
    render();
  });

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      localStorage.removeItem(legacyKey);
      temporary = false;
    } catch {
      temporary = true;
    }
    $("#storage").textContent = t(temporary ? "temporary" : "storage");
  }

  function summary() {
    const { app, week, shop, habits, day } = state;
    const list = app === "week" ? week.filter(item => item.day === day) : shop;
    const checked = app === "habits" ? habits.reduce((n, item) => n + item.checks.length, 0)
      : list.filter(item => item.done).length;
    const total = app === "habits" ? habits.length * 7 : list.length;
    $("#count").textContent = t(app + ".progress") + " · " + checked + " / " + total;
  }

  function checklist(item, name) {
    const label = element("label");
    const box = element("input");
    box.type = "checkbox";
    box.checked = item.done;
    box.onchange = () => {
      item.done = box.checked;
      summary();
      save();
    };
    label.append(box, element("span", name));
    return label;
  }

  function habit(item, name) {
    const group = element("div");
    group.className = "habit";
    for (const day of days) {
      const button = element("button", t("days")[day]);
      button.setAttribute("aria-label", name + " · " + t("days")[day]);
      button.ariaPressed = String(item.checks.includes(day));
      button.onclick = () => {
        if (item.checks.includes(day)) item.checks = item.checks.filter(value => value !== day);
        else item.checks.push(day);
        button.ariaPressed = String(item.checks.includes(day));
        summary();
        save();
      };
      group.append(button);
    }
    return group;
  }

  function row(item) {
    const node = element("div");
    node.className = "row";
    const name = item.title ?? t(item.sample);
    const remove = element("button", "×");
    remove.className = "remove";
    remove.setAttribute("aria-label", t("remove") + " " + name);
    remove.onclick = () => {
      state[state.app] = state[state.app].filter(entry => entry !== item);
      save();
      render();
      input.focus({ preventScroll: true });
    };
    if (state.app === "habits") node.append(element("strong", name), remove, habit(item, name));
    else node.append(checklist(item, name), remove);
    return node;
  }

  function dayButton(day) {
    const button = element("button", t("days")[day]);
    const total = state.week.filter(item => item.day === day).length;
    button.append(element("span", total));
    button.ariaPressed = String(day === state.day);
    button.onclick = () => {
      state.day = day;
      save();
      render();
      $("#days").children[day].focus({ preventScroll: true });
    };
    return button;
  }

  function render() {
    const { app, day } = state;
    const active = state.tutorial ? "learn" : app;
    $("#workspace").dataset.app = active;
    for (const tool of tools) {
      const match = tool.dataset.tool === active || (tool.dataset.tool === "learn" && !state.tutorial && tool.closest("#files"));
      if (tool.dataset.tool === active) tool.setAttribute("aria-current", "page");
      else if (match) tool.setAttribute("aria-current", "page");
      else tool.removeAttribute("aria-current");
    }
    $("#storage").textContent = t(temporary ? "temporary" : "storage");
    $("#window-foot").hidden = state.tutorial;
    $("#tutorial").hidden = !state.tutorial;
    $("#template").hidden = state.tutorial;
    if (state.tutorial) return;
    $("#template-text").textContent = t("recipe." + app) + " " + t("recipe.shared");
    $("#app-title").textContent = t(app + ".title");
    $("#days").hidden = app !== "week";
    $("#days").replaceChildren(...days.map(dayButton));
    items.replaceChildren();
    category.hidden = app !== "shop";
    if (app === "shop") {
      const current = category.value;
      category.replaceChildren(...categories.map(id => new Option(t(id), id, false, current === id)));
      for (const id of categories) {
        const group = state.shop.filter(item => item.category === id);
        if (group.length) items.append(element("h4", t(id)), ...group.map(row));
      }
    } else {
      const list = app === "week" ? state.week.filter(item => item.day === day) : state.habits;
      items.append(...list.map(row));
    }
    summary();
    $("#empty").hidden = items.childElementCount > 0;
    $("#empty").textContent = t(app + ".empty");
    input.placeholder = t(app + ".new");
    input.setAttribute("aria-label", input.placeholder);
  }

  const workspace = $("#workspace");
  const files = $("#files");
  const folders = $("#folders");
  const mobile = matchMedia("(max-width: 640px)");

  function showFiles(open) {
    const visible = Boolean(open && mobile.matches);
    folders.setAttribute("aria-expanded", String(visible));
    workspace.classList.toggle("files-open", visible);
  }
  showFiles(false);
  mobile.addEventListener("change", () => showFiles(false));
  folders.onclick = () => showFiles(!workspace.classList.contains("files-open"));
  files.onkeydown = event => {
    if (event.key === "Escape" && mobile.matches) {
      showFiles(false);
      folders.focus();
    }
  };

  function selectPage(name) {
    onSelectGuest?.();
    state.tutorial = name === "learn";
    if (!state.tutorial) state.app = name;
    const startFolder = $("#start-folder");
    if (startFolder) startFolder.open = true;
    $("#recipe").open = false;
    input.value = "";
    showFiles(false);
    save();
    render();
    const title = $(state.tutorial ? "#learn-title" : "#app-title");
    title.focus({ preventScroll: true });
    if (mobile.matches) folders.scrollIntoView({ block: "nearest" });
  }

  for (const tool of tools) tool.onclick = () => selectPage(tool.dataset.tool);
  const backBtn = $("#back-to-guide");
  if (backBtn) backBtn.onclick = () => selectPage("learn");
  $("#browse").onclick = () => {
    showFiles(true);
    const examplesFolder = $("#examples-folder");
    if (examplesFolder) {
      examplesFolder.open = true;
      const first = examplesFolder.querySelector("button");
      if (first) {
        first.focus();
        first.scrollIntoView({ block: "nearest" });
        return;
      }
      examplesFolder.querySelector("summary")?.focus();
    }
  };

  input.form.onsubmit = event => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    const { app, day } = state;
    const item = { title, done: false };
    if (app === "week") state.week.push({ ...item, day });
    if (app === "shop") state.shop.push({ ...item, category: category.value });
    if (app === "habits") state.habits.push({ title, checks: [] });
    save();
    render();
    input.value = "";
    input.focus();
    const visible = Array.from(items.querySelectorAll(".row"));
    visible.findLast(node => node.querySelector("span, strong").textContent === title)
      ?.scrollIntoView({ block: "nearest" });
  };
  $("#reset").onclick = () => {
    if (!confirm(t("confirm"))) return;
    state = initial();
    files.querySelectorAll("details").forEach(folder => { folder.open = true; });
    showFiles(false);
    input.value = "";
    category.selectedIndex = 0;
    save();
    render();
  };
  return render;
}
