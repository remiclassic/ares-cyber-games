import { esc } from "../../ui/dom";
import { onAct, paint, type PuzzleDef } from "../kit";
import { bitsOf, frequencies, generate, hint, isSolved, printable, toHex, xor, type Level } from "./engine";

const ICON = `<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="17" stroke="currentColor" stroke-width="2.6"/><path d="M24 7v34M7 24h34" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="24" r="5" fill="currentColor"/></svg>`;

const HUES = [196, 36, 150, 300];
const show = (byte: number): string => (byte === 0x20 ? "␣" : printable(byte) ? String.fromCharCode(byte) : "·");

export const crib: PuzzleDef<Level> = {
  id: "crib",
  title: "Crib",
  tagline: "Know a little. Recover the rest.",
  blurb: "A message was scrambled with a short repeating XOR key. You know a few characters of what it says. That is all you need to find the key and read the rest.",
  skill: "XOR and known-plaintext",
  tint: "#ff7ab8",
  icon: ICON,
  counts: { moves: "Bit flips" },
  idea: [
    { title: "XOR compares two bits", body: "The result is 1 where they differ and 0 where they match. Each byte of the message was XORed with a byte of the key." },
    { title: "XOR undoes itself", body: "Cipher XOR key gives the message back. And so cipher XOR message gives the <em>key</em>. If you know what one byte says, you know that byte of the key." },
    { title: "A short key repeats", body: "With a key of three bytes, the 1st, 4th and 7th characters all use key byte 1. Find each key byte once, from any column that uses it, and every column falls." },
  ],
  inPractice: "Malware hides its strings and settings this way because it is cheap, and analysts break it this way because files and protocols begin predictably. It is also why a real cipher never reuses a key stream: known text plus reuse gives the key away.",
  generate,
  brief: (level) =>
    `This message was XORed with a repeating key of <b>${level.keyLength} byte${level.keyLength === 1 ? "" : "s"}</b>. ${
      level.crib ? `<b>What you know:</b> ${esc(level.crib.why)}.` : "<b>What you know:</b> it is a plain English sentence, and in English text the commonest byte is the space (hex 20)."
    } Flip key bits until the whole message reads.`,
  mount(host, level, ctx) {
    const key: number[] = level.key.map(() => 0);
    const expect: Record<number, string> = {};
    if (level.crib) [...level.crib.text].forEach((ch, offset) => (expect[level.crib!.pos + offset] = ch));
    // Start on a column worth looking at: the known text, or the commonest cipher byte.
    let column = level.crib ? level.crib.pos : level.cipher.indexOf(frequencies(level.cipher)[0].byte);
    const hueOf = (index: number) => HUES[(index % level.keyLength) % HUES.length];

    const bitRow = (label: string, byte: number, tail: string, cls = "", other?: number): string =>
      `<div class="cb-bits ${cls}"><span class="cb-rowlab">${label}</span>${bitsOf(byte)
        .map((bit, index) => `<i class="${bit ? "one" : ""} ${other !== undefined && bitsOf(other)[index] !== bit ? "diff" : ""}">${bit}</i>`)
        .join("")}<span class="cb-tail">${tail}</span></div>`;

    const render = () => {
      const plain = xor(level.cipher, key);
      const slot = column % level.keyLength;
      const wanted = expect[column];
      const current = plain[column];
      const matches = wanted !== undefined && wanted.charCodeAt(0) === current;
      const strip = level.cipher
        .map((byte, index) => {
          const known = expect[index];
          const ok = known !== undefined && known.charCodeAt(0) === plain[index];
          return `<button class="cb-col ${index === column ? "on" : ""} ${known !== undefined ? (ok ? "ok" : "want") : ""}" style="--hue: ${hueOf(index)}" data-act="col" data-col="${index}" data-k="col-${index}" aria-pressed="${index === column}" aria-label="Column ${index + 1}: cipher ${toHex(byte)}, key byte ${(index % level.keyLength) + 1}, reads ${printable(plain[index]) ? String.fromCharCode(plain[index]) : "not printable"}${known !== undefined ? `, should read ${known}` : ""}">
            <span class="cb-known">${known !== undefined ? esc(known === " " ? "␣" : known) : ""}</span>
            <code>${toHex(byte)}</code>
            <span class="cb-k">K${(index % level.keyLength) + 1}</span>
            <b class="${printable(plain[index]) ? "" : "raw"}">${esc(show(plain[index]))}</b>
          </button>`;
        })
        .join("");
      const common = frequencies(level.cipher).slice(0, 3);
      paint(
        host,
        `<div class="cb">
          <div class="cb-legend"><span>known</span><span>cipher</span><span>key byte</span><span>reads</span></div>
          <div class="cb-strip" role="group" aria-label="The message, one column per byte">${strip}</div>
          ${level.crib ? "" : `<p class="cb-freq">Commonest cipher bytes: ${common.map((entry) => `<code>${toHex(entry.byte)}</code> ×${entry.count}`).join(", ")}. Pick a column holding the commonest one and say it should be a space.</p>`}
          <div class="cb-keys">
            <span class="pz-label">Key</span>
            ${key.map((byte, index) => `<span class="cb-keybyte ${index === slot ? "on" : ""}" style="--hue: ${HUES[index % HUES.length]}">K${index + 1} <code>${toHex(byte)}</code></span>`).join("")}
          </div>
          <div class="cb-bench" style="--hue: ${hueOf(column)}">
            <h4>Column ${column + 1} uses key byte K${slot + 1}</h4>
            ${bitRow("Cipher", level.cipher[column], `<code>${toHex(level.cipher[column])}</code>`)}
            <div class="cb-bits key"><span class="cb-rowlab">Key K${slot + 1}</span>${bitsOf(key[slot])
              .map((bit, index) => `<button class="cb-bit ${bit ? "one" : ""}" data-act="bit" data-bit="${7 - index}" data-k="bit-${7 - index}" aria-pressed="${!!bit}" aria-label="Key bit worth ${1 << (7 - index)}: ${bit ? "on" : "off"}" ${ctx.isSolved() ? "disabled" : ""}>${bit}</button>`)
              .join("")}<span class="cb-tail"><code>${toHex(key[slot])}</code></span></div>
            ${bitRow("Reads", current, `<code>${toHex(current)}</code> <b>${esc(show(current))}</b>`, "out", wanted !== undefined ? wanted.charCodeAt(0) : undefined)}
            ${wanted !== undefined ? bitRow("Should be", wanted.charCodeAt(0), `<code>${toHex(wanted.charCodeAt(0))}</code> <b>${esc(wanted === " " ? "␣" : wanted)}</b>`, "want") : `<div class="cb-bits want empty"><span class="cb-rowlab">Should be</span><span class="cb-none">type what you expect this byte to be →</span></div>`}
            <label class="cb-expect">This byte should be <input type="text" maxlength="1" value="${esc(wanted ?? "")}" data-k="expect" aria-label="The character this byte should be" ${ctx.isSolved() ? "disabled" : ""} /> <button class="btn" data-act="space" data-k="space" ${ctx.isSolved() ? "disabled" : ""}>a space</button> ${wanted !== undefined ? (matches ? `<span class="ok">✓ it does</span>` : `<span class="no">Flip the key bits under each highlighted difference.</span>`) : ""}</label>
          </div>
        </div>`,
      );
    };

    const finish = () => {
      render();
      const at = level.crib?.pos ?? level.cipher.indexOf(frequencies(level.cipher)[0].byte);
      const known = level.crib ? level.crib.text[0] : " ";
      ctx.solve({
        headline: `Key ${level.key.map(toHex).join(" ")}`,
        par: level.par,
        slack: level.keyLength + 1,
        lines: [
          `The message: <code>${esc(level.plain)}</code>`,
          `Cipher XOR known text is the key. Column ${at + 1}: <code>${toHex(level.cipher[at])}</code> XOR “${esc(known === " " ? "space" : known)}” (<code>${toHex(known.charCodeAt(0))}</code>) = <code>${toHex(level.cipher[at] ^ known.charCodeAt(0))}</code>, which is K${(at % level.keyLength) + 1}.`,
          level.keyLength > 1 ? `The key repeats every ${level.keyLength} bytes, so ${level.keyLength} known characters in a row were enough for all ${level.cipher.length}.` : `One key byte, so one known character was enough for all ${level.cipher.length}.`,
        ],
      });
    };

    onAct(host, (act, element) => {
      if (ctx.isSolved()) return;
      if (act === "col") column = Number(element.dataset.col);
      else if (act === "space") expect[column] = " ";
      else if (act === "bit") {
        key[column % level.keyLength] ^= 1 << Number(element.dataset.bit);
        ctx.move();
        if (isSolved(level, key)) return finish();
      }
      render();
    });
    host.addEventListener("input", (event) => {
      const input = event.target as HTMLInputElement;
      if (input.dataset.k !== "expect") return;
      if (input.value) expect[column] = input.value.slice(-1);
      else delete expect[column];
      render();
    });

    render();
    return {
      hint() {
        const next = hint(level, key);
        if (!next) return;
        ctx.usedHint();
        key[next.index] = next.byte;
        const at = level.cipher.findIndex((_, index) => index % level.keyLength === next.index && expect[index] !== undefined);
        column = at >= 0 ? at : next.index;
        ctx.note(
          at >= 0
            ? `<b>K${next.index + 1} is ${toHex(next.byte)}.</b> Column ${at + 1}: cipher <code>${toHex(level.cipher[at])}</code> XOR “${esc(expect[at] === " " ? "space" : expect[at])}” (<code>${toHex(expect[at].charCodeAt(0))}</code>) = <code>${toHex(next.byte)}</code>. A 1 wherever the two differ.`
            : `<b>K${next.index + 1} is ${toHex(next.byte)}.</b>`,
          "hint",
        );
        if (isSolved(level, key)) return finish();
        render();
      },
    };
  },
};
