import { ArrowUpRight, X, createElement } from "lucide";
import "./gallery.css";

const examples = [
  {
    mode: "?disk",
    title: "Search on disk",
    description:
      "Find a path across two million states with temporary storage.",
    diagram: `<path d="M20 36H53L88 15H121M53 36L88 57H121"/><g class="blue"><path d="M20 36H121"/><circle cx="20" cy="36" r="4"/><circle cx="53" cy="36" r="4"/><circle cx="88" cy="36" r="4"/></g><rect x="121" y="8" width="42" height="14" rx="4"/><rect class="blue" x="121" y="29" width="42" height="14" rx="4"/><rect x="121" y="50" width="42" height="14" rx="4"/>`,
  },
  {
    mode: "?million",
    title: "Search a million states",
    description: "Follow the live graph and spot two violations.",
    diagram: `<path d="M18 36Q40 36 52 18T90 10H160M52 18L90 27H160M18 36Q40 36 52 54T90 62H160M52 54L90 45H160"/><path class="blue" d="M18 36Q40 36 52 18L90 27H160"/><g class="blue"><circle cx="18" cy="36" r="4"/><circle cx="52" cy="18" r="4"/><circle cx="90" cy="27" r="4"/><circle cx="160" cy="27" r="5"/></g><g class="red"><circle cx="124" cy="45" r="4"/><circle cx="150" cy="62" r="4"/></g>`,
  },
  {
    mode: "?atlas",
    title: "Explore the full graph",
    description: "Zoom into branches across 262,144 states.",
    diagram: `<path d="M20 36H57L100 16H155M57 36L100 56H155M100 16L155 36L100 56"/><g class="blue"><circle cx="20" cy="36" r="4"/><circle cx="57" cy="36" r="6"/><circle cx="100" cy="16" r="7"/><circle cx="100" cy="56" r="7"/></g><g class="green"><circle cx="155" cy="16" r="8"/><circle cx="155" cy="36" r="9"/><circle cx="155" cy="56" r="8"/></g>`,
  },
  {
    mode: "?snapshots",
    title: "Overlay saved maps",
    description: "Compare two checkouts and follow changed branches.",
    diagram: `<path d="M21 36H78L147 36"/><path class="green" d="M78 36Q100 10 147 10"/><path class="red" stroke-dasharray="4 4" d="M78 36Q100 62 147 62"/><circle cx="21" cy="36" r="7"/><circle class="blue" cx="78" cy="36" r="10"/><circle class="green" cx="147" cy="10" r="7"/><circle cx="147" cy="36" r="7"/><circle class="red" cx="147" cy="62" r="7"/>`,
  },
  {
    mode: "?large",
    title: "Search 4,096 states",
    description: "Follow a binary tree to the edge of the expanded map.",
    diagram: `<path d="M90 8V20H51V38H30V57M51 38H73V57M90 20H129V38H108V57M129 38H150V57"/><path class="blue" d="M90 8V20H51V38H30V57"/><circle class="blue" cx="90" cy="8" r="6"/><circle class="green" cx="30" cy="57" r="9"/><circle cx="73" cy="57" r="6"/><circle cx="108" cy="57" r="6"/><circle cx="150" cy="57" r="6"/>`,
  },
  {
    mode: "?auto",
    title: "Auto validate a release",
    description: "Follow twelve checks through a revoked key and a late hold.",
    diagram: `<path d="M25 36H155M55 36V15H115V36M115 36V57H55V36"/><g class="blue"><circle cx="25" cy="36" r="9"/><path d="M78 10L85 15L78 20M92 52L85 57L92 62"/></g><g class="red"><circle cx="55" cy="36" r="9"/><circle cx="115" cy="36" r="9"/></g><g class="green"><circle cx="155" cy="36" r="13"/><path d="M149 36L154 41L162 31"/></g>`,
  },
  {
    mode: "?rounds",
    title: "Compare validation rounds",
    description:
      "Refine dispatch checks after damage and recall, then test again.",
    diagram: `<path d="M24 36H51L76 13H105L129 36H158M51 36L76 59H105L129 36"/><g class="blue"><circle cx="24" cy="36" r="9"/><circle cx="51" cy="36" r="6"/></g><g class="red"><circle cx="90" cy="13" r="11"/><circle cx="90" cy="59" r="11"/><path d="M85 8L95 18M85 18L95 8M85 54L95 64M85 64L95 54"/></g><g class="green"><circle cx="158" cy="36" r="13"/><path d="M152 36L157 41L165 31"/></g>`,
  },
  {
    mode: "?audit",
    title: "Validate a condition",
    description: "Refine nine entry checks after a badge is revoked.",
    diagram: `<path d="M28 36H81L109 14H153M81 36L109 58H153"/><g class="blue"><circle cx="28" cy="36" r="8"/><circle cx="53" cy="36" r="8"/><circle cx="78" cy="36" r="8"/></g><g class="green"><circle cx="153" cy="14" r="12"/><path d="M147 14L152 19L159 9"/></g><g class="red"><circle cx="153" cy="58" r="12"/><path d="M148 53L158 63M148 63L158 53"/></g>`,
  },
  {
    mode: "?infer",
    title: "Infer a release rule",
    description: "Find a five-part condition across 32 release decisions.",
    diagram: `<path d="M22 36H148M22 12H60L86 36L60 60H22M86 12H106L130 36L106 60H86"/><g class="blue"><circle cx="22" cy="12" r="7"/><circle cx="22" cy="60" r="7"/><circle cx="22" cy="36" r="7"/><circle cx="86" cy="12" r="7"/><circle cx="86" cy="60" r="7"/></g><g class="green"><circle cx="150" cy="36" r="13"/><path d="M144 36L149 41L157 31"/></g>`,
  },
  {
    mode: "?rank",
    title: "Rank passing paths",
    description: "See who can stay inside after their escort leaves.",
    diagram: `<path d="M23 36H58Q69 36 69 23T82 10H150M57 36H123M58 36Q69 36 69 49T82 62H105"/><g class="blue"><circle cx="23" cy="36" r="9"/><circle cx="123" cy="36" r="8" stroke-dasharray="4 3"/></g><g class="green"><circle cx="150" cy="10" r="9"/><path d="M145 10L149 14L155 6"/></g><g class="red"><rect x="97" y="54" width="16" height="16" rx="4"/><path d="M102 59L108 65M102 65L108 59"/></g>`,
  },
  {
    mode: "?future",
    title: "Check what happens next",
    description: "Compare two passing balances after a renewal fee.",
    diagram: `<path d="M22 36H44Q56 36 56 24T68 12H152M44 36Q56 36 56 48T68 60H152"/><g class="blue"><circle cx="22" cy="36" r="9"/><circle cx="85" cy="12" r="8"/><circle cx="85" cy="60" r="8"/></g><g class="red"><rect x="140" y="2" width="24" height="20" rx="6"/><path d="M152 7V13M152 16V17"/></g><g class="green"><circle cx="152" cy="60" r="10"/><path d="M147 60L151 64L157 56"/></g>`,
  },
  {
    mode: "?avoid",
    title: "Find a passing path",
    description: "Add a second review to publish without a violation.",
    diagram: `<path d="M26 36H56Q70 36 70 23T84 10H150M56 36Q70 36 70 49T84 62H150"/><g class="blue"><circle cx="26" cy="36" r="10"/><circle cx="102" cy="62" r="8"/></g><g class="red"><circle cx="150" cy="10" r="9"/><path d="M147 7L153 13M153 7L147 13"/></g><g class="green"><circle cx="150" cy="62" r="9"/><path d="M146 62L149 65L155 59"/></g>`,
  },
  {
    mode: "?overlay",
    title: "Overlay failure graphs",
    description: "Trace two totals back to the same fee and different carts.",
    diagram: `<path d="M24 12L96 36L24 60M24 36H150"/><g class="blue"><rect x="12" y="4" width="24" height="16" rx="5"/><rect x="12" y="52" width="24" height="16" rx="5"/><circle cx="96" cy="36" r="13"/></g><circle cx="24" cy="36" r="7"/><g class="red"><circle cx="150" cy="36" r="10"/></g>`,
  },
  {
    mode: "?failures",
    title: "Compare failures",
    description: "Find the shared fee behind two different overcharges.",
    diagram: `<g class="blue"><path d="M34 36H64Q76 36 76 23T88 10H128M64 36Q76 36 76 49T88 62H128"/><circle cx="24" cy="36" r="10"/><circle cx="76" cy="36" r="6"/></g><g class="red"><rect x="128" y="2" width="32" height="18" rx="5"/><rect x="128" y="52" width="32" height="18" rx="5"/><path d="M144 7V15M144 57V65"/></g>`,
  },
  {
    mode: "?graph",
    title: "Animate dependencies",
    description: "Watch pricing and approval inputs converge on a charge.",
    diagram: `<path d="M26 12L88 36L26 60M26 36H88M88 36H152"/><g class="blue"><circle cx="26" cy="12" r="8"/><circle cx="26" cy="60" r="8"/><circle cx="88" cy="36" r="12"/></g><g class="green"><circle cx="26" cy="36" r="8"/></g><g class="red"><circle cx="152" cy="36" r="15"/></g>`,
  },
  {
    mode: "?causes",
    title: "Explain a decision",
    description:
      "Trace the rate selection and the checks that allowed a charge.",
    diagram: `<path d="M36 36H65M95 36H108Q116 36 116 44V56H138" stroke-dasharray="4 4"/><g class="blue"><circle cx="26" cy="36" r="10"/><path d="M36 36H65M95 36H108Q116 36 116 28V16H138"/><path d="M80 21L95 36L80 51L65 36Z"/></g><g class="red"><rect x="138" y="6" width="30" height="20" rx="6"/></g><rect x="138" y="46" width="30" height="20" rx="6"/>`,
  },
  {
    mode: "?groups",
    title: "Group search conditions",
    description: "Combine AND and OR to find a risky release.",
    diagram: `<path d="M46 14H103Q113 14 113 24V36H140M46 39H80V59H46M80 49H103Q113 49 113 39V36"/><g class="blue"><rect x="12" y="6" width="34" height="16" rx="5"/><rect x="12" y="31" width="34" height="16" rx="5"/><rect x="12" y="51" width="34" height="16" rx="5"/><circle cx="80" cy="49" r="6"/><circle cx="113" cy="36" r="6"/></g><g class="green"><circle cx="150" cy="36" r="11"/></g>`,
  },
  {
    mode: "?lineage",
    title: "Trace a value",
    description: "Follow an overcharge back to the cart and its fees.",
    diagram: `<path d="M36 14H71Q82 14 82 25V47Q82 58 71 58H36M82 36H128"/><g class="blue"><circle cx="26" cy="14" r="10"/><circle cx="26" cy="58" r="10"/><circle cx="82" cy="36" r="12"/></g><g class="red"><rect x="128" y="22" width="38" height="28" rx="7"/><path d="M147 29V37M147 42V43" stroke-width="3"/></g>`,
  },
  {
    mode: "?compound",
    title: "Combine conditions",
    description: "Find a live release with too few reviews.",
    diagram: `<g class="blue"><path d="M48 16H69Q80 16 80 26V46Q80 56 69 56H48M48 36H122"/><rect x="10" y="8" width="38" height="16" rx="5"/><rect x="10" y="28" width="38" height="16" rx="5"/><rect x="10" y="48" width="38" height="16" rx="5"/></g><g class="green"><circle cx="139" cy="36" r="17"/><path d="m131 36 6 6 10-12"/></g>`,
  },
  {
    mode: "?counterexample",
    title: "Explain a violation",
    description: "Trace a failed check and try the passing branch.",
    diagram: `<path d="M52 36C83 36 81 15 118 15M52 36C83 36 81 56 118 56"/><g class="blue"><rect x="10" y="24" width="42" height="24" rx="6"/></g><g class="red"><rect x="118" y="4" width="48" height="22" rx="6"/><path d="M138 11L146 19M138 19L146 11"/></g><g class="green"><rect x="118" y="45" width="48" height="22" rx="6"/><path d="m136 56 4 4 8-9"/></g>`,
  },
  {
    mode: "?target",
    title: "Find a target state",
    description: "Search for n = 42 and trace the path to it.",
    diagram: `<g class="blue"><path d="M15 36H51L79 12H116M51 36L79 59H116M79 35H116"/><circle cx="14" cy="36" r="6"/></g><g class="green"><circle cx="137" cy="36" r="21"/><circle cx="137" cy="36" r="12"/><circle cx="137" cy="36" r="4" fill="currentColor"/><path d="M137 36L164 9L165 2M164 9L173 9"/></g>`,
  },
  {
    mode: "?frontier",
    title: "Expand one branch",
    description:
      "Start with seven states. Grow one branch without exploring its siblings.",
    diagram: `<g class="blue"><path d="M22 36C49 36 41 17 70 17M22 36C49 36 41 55 70 55M78 17H132"/><circle cx="15" cy="36" r="7"/><circle cx="74" cy="17" r="6"/><circle cx="74" cy="55" r="6" stroke-dasharray="3 3"/></g><g class="green"><circle cx="144" cy="17" r="12"/><path d="M139 17H149M144 12V22"/></g>`,
  },
  {
    mode: "?guards",
    title: "Why can’t I ship?",
    description:
      "Find the missing conditions and preview a route that enables shipping.",
    diagram: `<g class="blue"><rect x="8" y="10" width="42" height="20" rx="6"/><rect x="8" y="42" width="42" height="20" rx="6"/><path d="M50 20C76 20 63 36 92 36M50 52C76 52 63 36 92 36M114 36H145"/></g><g class="green"><circle cx="103" cy="36" r="11"/><path d="m98 36 4 4 6-8"/></g><g class="red"><rect x="145" y="32" width="21" height="16" rx="4"/><path d="M150 32V27a6 6 0 0 1 12 0v5"/></g>`,
  },
  {
    mode: "?nested",
    title: "Compare two queues",
    description: "Trace two limits through nested counters.",
    diagram: `<g class="blue"><rect x="7" y="18" width="52" height="36" rx="8"/><path d="M59 36C94 36 82 15 114 15M59 36C94 36 82 57 114 57"/><path d="M21 30H46M21 41H36"/></g><g class="green"><rect x="114" y="4" width="58" height="22" rx="6"/><rect x="114" y="46" width="58" height="22" rx="6"/><path d="M127 15H141M127 57H157" stroke-width="5"/></g>`,
  },
  {
    mode: "?flow",
    title: "Trace a stock check",
    description: "Preview a shipment and trace its inputs across three files.",
    diagram: `<g class="blue"><path d="M48 17C86 17 81 36 128 36M48 55C86 55 81 36 128 36"/><rect x="12" y="7" width="36" height="20" rx="6"/><rect x="12" y="45" width="36" height="20" rx="6"/></g><g class="green"><rect x="125" y="20" width="38" height="32" rx="8"/><path d="m137 36 5 5 9-11"/></g>`,
  },
  {
    mode: "?guide",
    title: "Guide a delivery",
    description: "Run to the next fork and choose a shipping option.",
    diagram: `<g class="blue"><path d="M49 36C89 36 84 16 120 16"/><path d="M49 36C89 36 84 56 120 56"/><rect x="15" y="24" width="40" height="24" rx="6"/></g>
    <rect x="120" y="5" width="44" height="22" rx="6"/><rect x="120" y="45" width="44" height="22" rx="6"/>
    <g class="blue"><circle cx="35" cy="36" r="5"/><path d="M132 16H152M132 56H152"/></g>`,
  },
  {
    mode: "",
    title: "Inspect a trace",
    description: "See what changed on a payment retry.",
    diagram: `<path d="M18 36H162"/><circle cx="18" cy="36" r="6"/><circle cx="66" cy="36" r="6"/><circle cx="162" cy="36" r="6"/>
    <g class="blue"><circle cx="114" cy="36" r="17" opacity=".15" fill="currentColor"/><circle cx="114" cy="36" r="11"/><path d="m109 36 3 3 7-7"/></g>`,
  },
  {
    mode: "?explore",
    title: "Explore the map",
    description: "Choose a branch and preview its effects.",
    diagram: `<path d="M30 36C65 36 55 16 90 16S115 36 150 36"/>
    <path class="blue" d="M30 36C65 36 55 56 90 56S115 36 150 36"/>
    <rect x="15" y="26" width="30" height="20" rx="6"/><rect x="75" y="6" width="30" height="20" rx="6"/><rect x="135" y="26" width="30" height="20" rx="6"/>
    <rect class="blue" x="75" y="46" width="30" height="20" rx="6"/><path class="blue" d="M85 56h10m-4-4 4 4-4 4"/>`,
  },
  {
    mode: "?motion",
    title: "Replay a path",
    description: "Watch the order status change at each step.",
    diagram: `<path d="M18 56H162M18 15H162" stroke-dasharray="2 5"/><path class="green" d="M18 48H52V30H87V44H124V20H162"/>
    <g class="blue"><path d="M87 8V64"/><circle cx="87" cy="44" r="5"/><path d="M82 8h10l-5 6Z" fill="currentColor"/></g>`,
  },
  {
    mode: "?compare",
    title: "Compare paths",
    description: "Find where shipping and refunding diverge.",
    diagram: `<path d="M20 36H68"/><path class="blue" d="M68 36C105 36 92 15 126 15H156"/><path class="green" d="M68 36C105 36 92 57 126 57H156"/>
    <circle cx="20" cy="36" r="6"/><circle cx="68" cy="36" r="6"/>
    <rect class="blue" x="129" y="6" width="32" height="18" rx="5"/><rect class="green" x="129" y="48" width="32" height="18" rx="5"/>`,
  },
  {
    mode: "?check",
    title: "Check an invariant",
    description: "Trace a refund that breaks a model rule.",
    diagram: `<path d="M26 36H74Q96 36 104 25T140 14"/><path class="red" d="M74 36Q96 36 104 47T140 58"/>
    <circle cx="26" cy="36" r="6"/><circle cx="74" cy="36" r="6"/><circle cx="140" cy="14" r="6"/>
    <g class="red"><path d="M137 41Q140 36 143 41L154 60Q156 64 151 64H129Q124 64 126 60Z"/><path d="M140 47V54M140 58V59" stroke-width="2.4"/></g>`,
  },
  {
    mode: "?progress",
    title: "Track progress",
    description: "Find transitions you haven’t tried yet.",
    diagram: `<g stroke-width="12"><path d="M30 28H150M30 46H150" opacity=".25"/><path class="blue" d="M30 28H126"/><path class="green" d="M30 46H103"/></g>`,
  },
];

export function gallery(open: (mode: string) => void) {
  const dialog = document.querySelector<HTMLDialogElement>("#gallery")!;
  const heading = document.createElement("h2");
  heading.id = "gallery-title";
  heading.textContent = "Examples";
  dialog.setAttribute("aria-labelledby", heading.id);
  const close = document.createElement("button");
  close.ariaLabel = "Close examples";
  close.append(createElement(X, { width: 17, height: 17 }));
  close.onclick = () => dialog.close();
  const cards = document.createElement("div");
  for (const example of examples) {
    const card = document.createElement("button");
    card.innerHTML = `<svg viewBox="0 0 180 72" aria-hidden="true">${example.diagram}</svg>
    <b>${example.title}</b><span>${example.description}</span>`;
    card.append(
      createElement(ArrowUpRight, {
        width: 15,
        height: 15,
        "aria-hidden": "true",
      }),
    );
    card.onclick = () => {
      dialog.close();
      open(example.mode);
    };
    cards.append(card);
  }
  dialog.replaceChildren(heading, close, cards);
}
