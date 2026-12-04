import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { formatDay, generate, hint, slotName, validate, type Cert, type Check, type Level } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="4" y="17" width="16" height="14" rx="7" stroke="currentColor" stroke-width="2.6"/><rect x="16" y="17" width="16" height="14" rx="7" stroke="currentColor" stroke-width="2.6" opacity=".6"/><rect x="28" y="17" width="16" height="14" rx="7" fill="currentColor"/><path d="m32.5 24 2.6 2.6 4.6-5" stroke="#07101f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const trustline: PuzzleDef<Level> = {
  id: "trustline",
  title: "Trustline",
  tagline: "Who vouches for whom?",
  blurb: "Your browser is about to trust a website. From a pile of certificates, build the one chain it would accept, and spot why each of the others fails.",
  skill: "Certificates and TLS trust",
  tint: "#f6b93b",
  icon: ICON,
  counts: { misses: "Failed verifies" },
  idea: [
    { title: "A certificate is a signed claim", body: "It says “this key belongs to this name”, and someone else signs it. That someone has a certificate too, signed by someone else, up to a <em>root</em> that signs itself." },
    { title: "Roots are trusted because they are already there", body: "Anyone can make a self-signed root. The only ones that count are those already in your device's trust store before the connection starts." },
    { title: "Every link is checked, every time", body: "The name must cover the host. Every certificate must be in date. Each one must be signed by the <em>key</em> of the next (same name is not enough), and the signer must be allowed to sign." },
  ],
  inPractice: "A certificate warning is one of these checks failing. Reading which one, expired, wrong name, or an unknown root that could be someone in the middle, tells you whether to renew a certificate or call the security team.",
  generate,
  brief: (level) => `Your browser is connecting to <b>${esc(level.host)}</b>. Today is <b>${formatDay(level.today)}</b>. Build the chain of ${level.length} it would accept: the server's certificate first, then whoever signed each one, ending at a trusted root. Then press <b>Verify</b>.`,
  mount(host, level, ctx) {
    const chain: (Cert | null)[] = Array(level.length).fill(null);
    let target = 0; // the slot the next card goes to
    let checks: Check[] | null = null;
    const byId = new Map(level.cards.map((card) => [card.id, card]));

    const firstEmpty = () => {
      const index = chain.findIndex((cert) => !cert);
      return index < 0 ? level.length - 1 : index;
    };

    const fields = (card: Cert): string => `
      <dl>
        <div><dt>Issued to</dt><dd>${esc(card.subject)}</dd></div>
        ${card.names.length ? `<div><dt>Covers</dt><dd>${card.names.map(esc).join(", ")}</dd></div>` : ""}
        <div><dt>Issued by</dt><dd>${esc(card.issuer)}</dd></div>
        <div><dt>Valid</dt><dd>${formatDay(card.from)} to ${formatDay(card.to)}</dd></div>
        <div><dt>May sign others</dt><dd>${card.ca ? "Yes (CA)" : "No"}</dd></div>
        <div><dt>Its key</dt><dd><code>${card.keyId}</code></dd></div>
        <div><dt>Signed with key</dt><dd><code>${card.signedBy}</code></dd></div>
      </dl>
      ${card.trusted ? `<p class="tl-store">★ In this device's trust store</p>` : ""}`;

    const render = () => {
      const placed = new Set(chain.filter(Boolean).map((cert) => cert!.id));
      const full = chain.every(Boolean);
      const slots = chain
        .map((cert, slot) => {
          const results = checks?.filter((check) => check.slot === slot) ?? [];
          const bad = results.some((check) => !check.ok);
          return `<div class="tl-slot ${cert ? "filled" : ""} ${target === slot && !ctx.isSolved() ? "target" : ""} ${checks ? (bad ? "bad" : "good") : ""}">
            <button class="tl-slothead" data-act="slot" data-slot="${slot}" data-k="slot-${slot}" ${ctx.isSolved() ? "disabled" : ""} aria-label="${slotName(level, slot)}: ${cert ? `${esc(cert.subject)}. Click to take it out` : "empty. Click to fill this one next"}">
              <span>${slot + 1}. ${slotName(level, slot)}</span>${cert ? `<em>take out ✕</em>` : target === slot ? `<em>next card</em>` : ""}
            </button>
            <p class="tl-role">${slot === 0 ? `Must cover ${esc(level.host)}` : slot === level.length - 1 ? `Must have signed slot ${slot}, and be trusted already` : `Must have signed slot ${slot}`}</p>
            ${cert ? `<div class="tl-mini"><b>${esc(cert.subject)}</b><span>key <code>${cert.keyId}</code> · signed with <code>${cert.signedBy}</code></span></div>` : `<div class="tl-mini empty">Empty</div>`}
            ${results.length ? `<ul class="pz-checks">${results.map((check) => `<li class="${check.ok ? "ok" : "no"}"><span aria-hidden="true">${check.ok ? "✓" : "✕"}</span><span>${esc(check.text)}</span></li>`).join("")}</ul>` : ""}
          </div>`;
        })
        .join("");
      paint(
        host,
        `<div class="tl">
          <div class="tl-chain">${slots}</div>
          <div class="pz-actions">
            <button class="btn primary" data-act="verify" data-k="verify" ${full && !ctx.isSolved() ? "" : "disabled"}>Verify the chain</button>
            <span class="pz-label">${full ? "Every slot is filled." : `Pick a certificate for slot ${target + 1}.`}</span>
          </div>
          <div class="tl-cards" role="group" aria-label="Certificates">
            ${level.cards
              .map((card) => `<button class="tl-card ${placed.has(card.id) ? "used" : ""} ${card.trusted ? "trusted" : ""}" data-act="card" data-card="${card.id}" data-k="card-${card.id}" ${placed.has(card.id) || ctx.isSolved() ? "disabled" : ""}>${fields(card)}</button>`)
              .join("")}
          </div>
        </div>`,
      );
    };

    const finish = () => {
      const good = chain as Cert[];
      render();
      ctx.solve({
        headline: good.map((cert) => cert.subject).join(" ← "),
        lines: [
          ...good.slice(0, -1).map((cert, index) => `<b>${esc(cert.subject)}</b> was signed with key <code>${cert.signedBy}</code>, which is the key of <b>${esc(good[index + 1].subject)}</b>.`),
          `<b>${esc(good[good.length - 1].subject)}</b> signs itself, and is trusted only because it was already in the trust store.`,
          ...level.cards.filter((card) => level.traps[card.id]).map((card) => `Left out: <b>${esc(card.subject)}</b> (key <code>${card.keyId}</code>, valid to ${formatDay(card.to)}). ${esc(level.traps[card.id])}`),
        ],
      });
    };

    onAct(host, (act, element) => {
      if (ctx.isSolved()) return;
      if (act === "card") {
        chain[target] = byId.get(element.dataset.card!)!;
        checks = null;
        target = firstEmpty();
      } else if (act === "slot") {
        const slot = Number(element.dataset.slot);
        if (chain[slot]) {
          chain[slot] = null;
          checks = null;
        }
        target = slot;
      } else if (act === "verify") {
        checks = validate(level, chain);
        if (checks.every((check) => check.ok)) return finish();
        ctx.miss();
        const failed = checks.filter((check) => !check.ok).length;
        ctx.note(`<b>The browser would refuse this chain.</b> ${failed} check${failed === 1 ? "" : "s"} failed: the reasons are under each slot. One failed check anywhere is enough.`, "bad");
      }
      render();
    });

    render();
    return {
      hint() {
        const next = hint(level, chain);
        if (!next) {
          ctx.note("Every slot holds the right certificate. Press Verify.", "hint");
          return;
        }
        ctx.usedHint();
        // If the right card is sitting in another slot, take it out of there first.
        const elsewhere = chain.findIndex((cert) => cert?.id === next.card.id);
        if (elsewhere >= 0) chain[elsewhere] = null;
        chain[next.slot] = next.card;
        checks = null;
        target = firstEmpty();
        ctx.note(`<b>${slotName(level, next.slot)}:</b> ${esc(next.card.subject)} with key <code>${next.card.keyId}</code>. Compare it with the cards of the same name to see what sets it apart.`, "hint");
        render();
      },
    };
  },
};
