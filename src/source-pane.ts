import type { Project } from "./structure";
import type { Ref } from "./dependencies";

export type FileSpan = Project["files"][number];

export function sourcePane({ source, files }: Project) {
  const picker = document.querySelector<HTMLSelectElement>("#spec-file")!;
  const title = document.getElementById("spec-title")!;
  const code = document.getElementById("spec-text")!;
  const location = document.getElementById("spec-location")!;
  const jump = document.querySelector<HTMLButtonElement>("#spec-jump")!;
  picker.replaceChildren(...files.map((f) => new Option(f.path, f.path)));
  const fileAt = (start: number) =>
    files.find((file) => file.start <= start && start <= file.end)!;
  let current = files[0];
  function open(file: FileSpan) {
    current = file;
    picker.value = file.path;
    picker.title = file.path;
    picker.hidden = files.length === 1;
    title.hidden = !picker.hidden;
    picker.disabled = false;
    jump.hidden = true;
    location.textContent = "";
    code.textContent = source.slice(file.start, file.end);
    code.scrollTop = code.scrollLeft = 0;
  }
  function line(start: number) {
    location.textContent =
      "Line " + source.slice(current.start, start).split("\n").length;
  }
  function reveal(ref: Ref) {
    const file = fileAt(ref.start);
    open(file);
    const span = document.createElement("span");
    span.dataset.selected = "";
    span.textContent = source.slice(ref.start, ref.end);
    code.replaceChildren(
      source.slice(file.start, ref.start),
      span,
      source.slice(ref.end, file.end),
    );
    line(ref.start);
    span.scrollIntoView({ block: "center", inline: "nearest" });
  }
  function reset(start: number) {
    open(fileAt(start));
    picker.onchange = () => open(files[picker.selectedIndex]);
  }
  return {
    reset,
    open,
    fileAt,
    fileAtIndex: (i: number) => files[i],
    picker,
    line,
    reveal,
    jump,
    get current() {
      return current;
    },
  };
}
export type SourcePane = ReturnType<typeof sourcePane>;
