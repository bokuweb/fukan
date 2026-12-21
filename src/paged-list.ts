export function renderPage<T>(
  list: HTMLElement,
  items: T[],
  row: (item: T) => HTMLElement,
) {
  list.replaceChildren();
  list.scrollTop = 0;
  let start = 0;
  const more = document.createElement("button");
  more.className = "load-more";
  function append() {
    more.remove();
    const page = items.slice(start, start + 50);
    list.append(...page.map(row));
    start += page.length;
    if (start < items.length) {
      more.textContent = "Show more · " + (items.length - start) + " remaining";
      list.append(more);
    }
  }
  more.onclick = () => {
    const next = start;
    append();
    (list.children[next] as HTMLElement)?.focus();
  };
  append();
}
