export type AccentPresetId =
  | "monochrome"
  | "sky"
  | "azure"
  | "violet"
  | "emerald"
  | "amber"
  | "rose";

export interface AccentPreset {
  id: AccentPresetId;
  name: string;
  label: string;
  hex: string;
  fg: string;
  hover: string;
  hoverFg: string;
  soft: string;
}

export const ACCENT_STORAGE_KEY = "unidesk:accent:v1";
export const DEFAULT_ACCENT_ID: AccentPresetId = "monochrome";

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: "monochrome",
    name: "블랙 앤 화이트",
    label: "MONO (기본)",
    hex: "#111111",
    fg: "#FFFFFF",
    hover: "#383838",
    hoverFg: "#FFFFFF",
    soft: "rgba(17, 17, 17, 0.08)",
  },
  {
    id: "sky",
    name: "스카이 블루",
    label: "SKY BLUE",
    hex: "#92BAFF",
    fg: "#000000",
    hover: "#92BAFF",
    hoverFg: "#000000",
    soft: "rgba(146, 186, 255, 0.18)",
  },
  {
    id: "azure",
    name: "코발트 블루",
    label: "COBALT",
    hex: "#4188FE",
    fg: "#FFFFFF",
    hover: "#4188FE",
    hoverFg: "#FFFFFF",
    soft: "rgba(65, 136, 254, 0.14)",
  },
  {
    id: "violet",
    name: "바이올렛",
    label: "VIOLET",
    hex: "#540FA7",
    fg: "#FFFFFF",
    hover: "#540FA7",
    hoverFg: "#FFFFFF",
    soft: "rgba(84, 15, 167, 0.10)",
  },
  {
    id: "emerald",
    name: "포레스트 그린",
    label: "EMERALD",
    hex: "#059669",
    fg: "#FFFFFF",
    hover: "#059669",
    hoverFg: "#FFFFFF",
    soft: "rgba(5, 150, 105, 0.12)",
  },
  {
    id: "amber",
    name: "웜 앰버",
    label: "AMBER",
    hex: "#D97706",
    fg: "#FFFFFF",
    hover: "#D97706",
    hoverFg: "#FFFFFF",
    soft: "rgba(217, 119, 6, 0.12)",
  },
  {
    id: "rose",
    name: "크림슨 로즈",
    label: "ROSE",
    hex: "#E11D48",
    fg: "#FFFFFF",
    hover: "#E11D48",
    hoverFg: "#FFFFFF",
    soft: "rgba(225, 29, 72, 0.12)",
  },
];

export function getAccentPreset(id?: string): AccentPreset {
  return ACCENT_PRESETS.find(p => p.id === id) ?? ACCENT_PRESETS[0];
}

export function applyAccentPreset(id?: string) {
  if (typeof document === "undefined") return;
  const preset = getAccentPreset(id);
  const root = document.documentElement;
  root.style.setProperty("--accent", preset.hex);
  root.style.setProperty("--accent-fg", preset.fg);
  root.style.setProperty("--accent-hover", preset.hover);
  root.style.setProperty("--accent-hover-fg", preset.hoverFg);
  root.style.setProperty("--accent-soft", preset.soft);
  root.dataset.accent = preset.id;
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, preset.id);
  } catch {
    // ignore storage errors
  }
}

export function buildAccentBootstrapScript(): string {
  const map = Object.fromEntries(
    ACCENT_PRESETS.map(p => [p.id, [p.hex, p.fg, p.hover, p.hoverFg, p.soft]])
  );
  return `(function(){try{var id=localStorage.getItem(${JSON.stringify(ACCENT_STORAGE_KEY)})||${JSON.stringify(DEFAULT_ACCENT_ID)};var m=${JSON.stringify(map)};var v=m[id]||m.${DEFAULT_ACCENT_ID};var r=document.documentElement;r.style.setProperty("--accent",v[0]);r.style.setProperty("--accent-fg",v[1]);r.style.setProperty("--accent-hover",v[2]);r.style.setProperty("--accent-hover-fg",v[3]);r.style.setProperty("--accent-soft",v[4]);r.dataset.accent=m[id]?id:${JSON.stringify(DEFAULT_ACCENT_ID)};}catch(e){}})();`;
}
