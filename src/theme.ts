import { createElement, Monitor, Moon, Sun } from "lucide";
import "./theme.css";

const root = document.documentElement;
const theme = document.querySelector<HTMLSelectElement>("#theme")!;
const system = matchMedia("(prefers-color-scheme: dark)");
theme.value = root.dataset.preference ?? "system";
delete root.dataset.preference;

function applyTheme() {
  const preference = theme.value;
  const effective =
    preference === "system" ? (system.matches ? "dark" : "light") : preference;
  root.dataset.theme = effective;
  root.style.colorScheme = effective;
  const label = theme.parentElement!;
  label.title = "Color theme · " + theme.selectedOptions[0].text;
  label.querySelector("svg")?.remove();
  label.append(
    createElement(
      preference === "system" ? Monitor : effective === "dark" ? Moon : Sun,
      {
        width: 17,
        height: 17,
        "aria-hidden": "true",
      },
    ),
  );
}

theme.addEventListener("change", () => {
  applyTheme();
  try {
    localStorage.setItem("fukan.theme", theme.value);
  } catch {
    // The current tab still works when storage is blocked.
  }
});
system.addEventListener("change", applyTheme);
applyTheme();
