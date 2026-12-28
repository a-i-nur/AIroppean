const SVG_NS = "http://www.w3.org/2000/svg";

export const ICON_DEFS = {
  calendar: { tone: "violet", paths: ["M7 3v4m10-4v4M3 10h18m-13 5 3 3 5-5"], rects: [[3, 5, 18, 16, 3]] },
  cart: { tone: "orange", paths: ["M2 4h3l3 12h11l3-9H6"], circles: [[10, 20, 1], [18, 20, 1]] },
  leaf: { tone: "mint", paths: ["M12 21v-8Q12 4 22 4q0 10-10 10M12 18Q2 18 2 9q10 0 10 9"] },
  checklist: { tone: "blue", paths: ["M9 6h11M9 12h11M9 18h11M4 6l1.5 1.5L7.5 5M4 12l1.5 1.5L7.5 11M4 18l1.5 1.5L7.5 17"] },
  wallet: { tone: "mint", paths: ["M3 7a2 2 0 0 1 2-2h14v4H15a3 3 0 0 0 0 6h4v4H5a2 2 0 0 1-2-2V7Z", "M19 9h2v6h-2a3 3 0 0 1 0-6Z"] },
  book: { tone: "violet", paths: ["M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22V5.5Z", "M8 7h8M8 11h6"] },
  timer: { tone: "orange", paths: ["M10 2h4M12 14l3-3"], circles: [[12, 14, 8]] },
  suitcase: { tone: "orange", paths: ["M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M8 7v14M16 7v14"], rects: [[4, 7, 16, 14, 2]] },
  note: { tone: "blue", paths: ["M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4"] },
  chart: { tone: "blue", paths: ["M4 20h16M7 16v-5M12 16V8M17 16v-8"] },
  heart: { tone: "rose", paths: ["M12 20s-7-4.5-8.5-8.8C2.4 8 4.6 5 7.7 5c1.8 0 3.3 1 4.3 2.4C13 6 14.5 5 16.3 5c3.1 0 5.3 3 4.2 6.2C19 15.5 12 20 12 20Z"] },
  film: { tone: "rose", paths: ["M7 4v16M17 4v16M3 8h4M17 8h4M3 12h18M3 16h4M17 16h4"], rects: [[3, 4, 18, 16, 2]] },
  music: { tone: "violet", paths: ["M9 18V6l11-2v12"], circles: [[6.5, 18, 2.5], [17.5, 16, 2.5]] },
  home: { tone: "orange", paths: ["M3 11 12 3l9 8M5 10v10h14V10M10 20v-6h4v6"] },
  code: { tone: "blue", paths: ["m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16"] },
  star: { tone: "orange", paths: ["m12 3 2.7 5.6 6.2.9-4.5 4.4 1.1 6.1L12 17l-5.5 3 1.1-6.1-4.5-4.4 6.2-.9L12 3Z"] },
  tooth: { tone: "mint", paths: ["M7 4c-2.2 0-3.5 1.8-3.5 4.3 0 2.6.9 4.5 1.7 7.1.6 2 1.2 4.6 2.5 4.6 1 0 1.4-1.6 2-3.4.3-.9.8-1.4 2.3-1.4s2 .5 2.3 1.4c.6 1.8 1 3.4 2 3.4 1.3 0 1.9-2.6 2.5-4.6.8-2.6 1.7-4.5 1.7-7.1C20.5 5.8 19.2 4 17 4c-1.8 0-2.8.8-5 .8S8.8 4 7 4Z"] },
  trophy: { tone: "orange", paths: ["M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z", "M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"] },
  brain: { tone: "violet", paths: ["M12 4a3.5 3.5 0 0 0-3.4 2.7A3 3 0 0 0 5 9.5a3 3 0 0 0 1 5.6A3.2 3.2 0 0 0 9 19.5a3 3 0 0 0 3-1.2", "M12 4a3.5 3.5 0 0 1 3.4 2.7A3 3 0 0 1 19 9.5a3 3 0 0 1-1 5.6A3.2 3.2 0 0 1 15 19.5a3 3 0 0 1-3-1.2V4Z"] },
  file: { tone: "blue", paths: ["M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"] },
  app: { tone: "blue", rects: [[4, 4, 6.5, 6.5, 1.5], [13.5, 4, 6.5, 6.5, 1.5], [4, 13.5, 6.5, 6.5, 1.5], [13.5, 13.5, 6.5, 6.5, 1.5]] },
};

export const VALID_ICONS = new Set(Object.keys(ICON_DEFS));

const KEYWORD_MAP = [
  [/tooth|dental|зуб/, "tooth"],
  [/win|atlas|trophy|побед/, "trophy"],
  [/feynman|llm|brain|study|exam|учеб|экзам/, "brain"],
  [/watch|movie|film|doomsday|кино|фильм/, "film"],
  [/hous|rent|flat|home|frankfurt|квартир|дом/, "home"],
  [/habit|longer|health|heart|здоров|привыч/, "heart"],
  [/resume|cv|резюм/, "file"],
  [/budget|expense|money|wallet|расход|бюджет/, "wallet"],
  [/shop|cart|grocery|покуп/, "cart"],
  [/week|plan|calendar|недел|план/, "calendar"],
  [/pack|trip|travel|дорог/, "suitcase"],
  [/timer|focus|pomodoro|таймер/, "timer"],
  [/task|todo|check|задач/, "checklist"],
  [/book|read|книг/, "book"],
  [/music|song|музык/, "music"],
  [/chart|stat|график/, "chart"],
  [/code|dev|код/, "code"],
  [/note|journal|заметк/, "note"],
];

export function pickIconName(icon, id = "", name = "") {
  if (typeof icon === "string" && VALID_ICONS.has(icon.trim().toLowerCase())) {
    return icon.trim().toLowerCase();
  }
  const haystack = `${id} ${name}`.toLowerCase();
  for (const [pattern, preset] of KEYWORD_MAP) {
    if (pattern.test(haystack)) return preset;
  }
  return "app";
}

export function createAppIcon(icon, id = "", name = "") {
  const key = pickIconName(icon, id, name);
  const def = ICON_DEFS[key] || ICON_DEFS.app;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("app-ico", `ico-${def.tone}`);
  for (const d of def.paths || []) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  for (const [x, y, width, height, rx] of def.rects || []) {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(x));
    rect.setAttribute("y", String(y));
    rect.setAttribute("width", String(width));
    rect.setAttribute("height", String(height));
    rect.setAttribute("rx", String(rx));
    svg.append(rect);
  }
  for (const [cx, cy, r] of def.circles || []) {
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("cx", String(cx));
    circle.setAttribute("cy", String(cy));
    circle.setAttribute("r", String(r));
    svg.append(circle);
  }
  return svg;
}
