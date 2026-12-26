const key = "airoppean.guest.tasks.v1";
const samples = ["sample1", "sample2", "sample3"];
const initial = () => samples.map((sample, index) => ({ sample, done: index === 0 }));

export function setupTasks(t) {
  const list = document.querySelector("#tasks");
  const input = document.querySelector("#title");
  const filters = document.querySelectorAll("[data-filter]");
  let filter = "all";
  let tasks = initial();
  let temporary = false;

  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved) && saved.every(task =>
      typeof task?.done === "boolean" &&
      (samples.includes(task.sample) || typeof task.title === "string")
    )) tasks = saved;
  } catch {
    temporary = true;
  }

  function save(reset = false) {
    try {
      if (reset) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(tasks));
      temporary = false;
    } catch {
      temporary = true;
    }
    render();
  }

  function row(task) {
    const li = document.createElement("li");
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    const title = document.createElement("span");
    const remove = document.createElement("button");
    title.textContent = samples.includes(task.sample) ? t(task.sample) : task.title;
    checkbox.type = "checkbox";
    checkbox.checked = task.done;
    remove.textContent = "×";
    remove.setAttribute("aria-label", t("remove") + " " + title.textContent);
    label.append(checkbox, title);
    li.append(label, remove);

    checkbox.onchange = () => {
      task.done = checkbox.checked;
      const index = Array.from(list.children).indexOf(li);
      save();
      const next = list.children[index] ?? list.lastElementChild;
      (next?.querySelector("input") ?? input).focus({ preventScroll: true });
    };
    remove.onclick = () => {
      tasks = tasks.filter(item => item !== task);
      save();
      input.focus({ preventScroll: true });
    };
    return li;
  }

  function render() {
    const completed = tasks.filter(task => task.done).length;
    const visible = tasks.filter(task => filter === "all" || task.done === (filter === "done"));
    for (const button of filters) button.ariaPressed = String(filter === button.dataset.filter);
    document.querySelector("#count").textContent = completed + " / " + tasks.length;
    const progress = document.querySelector("#progress");
    progress.max = tasks.length || 1;
    progress.value = completed;
    list.replaceChildren(...visible.map(row));
    document.querySelector("#empty").hidden = visible.length > 0;
    document.querySelector("#storage").textContent = t(temporary ? "temporary" : "storage");
    input.placeholder = t("newTask");
  }

  for (const button of filters) {
    button.onclick = () => {
      filter = button.dataset.filter;
      render();
    };
  }
  input.form.onsubmit = event => {
    event.preventDefault();
    const title = input.value.trim();
    if (!title) return;
    tasks.push({ title, done: false });
    if (filter === "done") filter = "all";
    save();
    list.scrollTop = list.scrollHeight;
    input.value = "";
    input.focus();
  };
  document.querySelector("#reset").onclick = () => {
    if (!confirm(t("confirm"))) return;
    tasks = initial();
    filter = "all";
    input.value = "";
    save(true);
  };
  return render;
}
