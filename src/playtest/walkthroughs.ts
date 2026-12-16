import { esc } from "../ui/dom";

type Walkthrough = {
  design: string;
  skill: string;
  habit: string;
  work: string;
};

const guides: Record<string, Walkthrough> = {
  "defense.html": {
    design: "Spend limited credits on defenses, then run a wave to see which routes stay open.",
    skill: "Match each control to the step it can stop. A second control at a later step can still help if the first fails.",
    habit: "Test the loss of one control and check how much disruption the remaining plan causes.",
    work: "Security engineers can use this reasoning in a budget review to explain which purchase closes a real gap.",
  },
  "network-defense-v3.html": {
    design: "Guide a drone to Finance, compare requests with policy and test a gateway rule against live traffic in the simulation.",
    skill: "Trace where a request travels and identify which device can enforce a rule on that path.",
    habit: "Check two outcomes after a change. Forbidden traffic should stop and approved invoices should still arrive.",
    work: "Network teams can use these paired checks to catch overly broad rules before a change interrupts a business service.",
  },
  "blastradius.html": {
    design: "Two sensors count affected devices without naming them. Spend case time to check a device and decide what to isolate.",
    skill: "Compare overlapping groups to choose the most informative next check. A shared device is a lead until triage confirms it.",
    habit: "Separate what the readings prove from what still needs investigation before taking a system offline.",
    work: "Incident responders can explain the scope of a containment decision and why other devices can remain in service.",
  },
  "stillgreen.html": {
    design: "Interview colleagues and check records in a 3D incident room while the clock advances with each decision.",
    skill: "Identify what a green monitor actually checks and where a customer can still experience a failure.",
    habit: "Separate observations, reports and hypotheses. Preserve short-lived evidence before changing the system.",
    work: "An incident lead can give the next shift a clearer handoff covering confirmed impact, remaining uncertainty and the next check.",
  },
  "phishing-v2.html": {
    design: "Drag two clues from a message into evidence, make a decision and compare it with the feedback.",
    skill: "Compare the actual sender and link destination with the identity claimed in the message.",
    habit: "Pause when a request feels urgent. If the evidence is mixed, verify through a contact channel already on file.",
    work: "Employees can give the security team specific clues to investigate while avoiding unnecessary reports of legitimate requests.",
  },
};

export function learningNotes(page: string): string {
  const guide = guides[page];
  if (!guide) return "";
  return `<details class="learning-notes">
    <summary>What you’ll learn</summary>
    <dl>${[
      ["Game design", guide.design],
      ["Skill", guide.skill],
      ["Habit to reinforce", guide.habit],
      ["On the job", guide.work],
    ].map(([label, text]) => `<dt>${label}</dt><dd>${esc(text)}</dd>`).join("")}</dl>
  </details>`;
}

export function media(page: string, video?: string) {
  if (!guides[page] || !video) return null;
  const stem = video.replace(/\.mp4$/, "");
  return { src: video + "?playtest=2", poster: stem + ".jpg?playtest=2", preview: stem + "-preview.mp4", cover: stem + "-preview.jpg" };
}

export function setupPreviews(root: HTMLElement) {
  const dialog = document.createElement("dialog");
  dialog.className = "walkthrough";
  dialog.setAttribute("aria-labelledby", "walkthrough-title");
  dialog.innerHTML = `<header><h2 id="walkthrough-title"></h2><form method="dialog"><button class="btn">Close ×</button></form></header>
    <video controls playsinline preload="none"></video>`;
  document.body.append(dialog);
  const player = dialog.querySelector("video")!;
  dialog.addEventListener("close", () => {
    player.pause();
    player.removeAttribute("src");
    player.load();
  });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  for (const button of root.querySelectorAll<HTMLButtonElement>(".watch-game")) {
    const clip = button.querySelector("video")!;
    const show = () => {
      if (motion.matches || dialog.open || [...document.querySelectorAll<HTMLVideoElement>("video[controls]")].some(v => !v.paused)) return;
      clip.muted = true;
      void clip.play().catch(() => {});
    };
    button.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") show();
    });
    button.addEventListener("pointerleave", () => clip.pause());
    button.addEventListener("focus", () => { if (button.matches(":focus-visible")) show(); });
    button.addEventListener("blur", () => clip.pause());
    button.addEventListener("click", () => {
      dialog.querySelector("h2")!.textContent = button.dataset.title!;
      player.poster = clip.poster;
      player.src = button.dataset.movie!;
      dialog.showModal();
      clip.pause();
      void player.play().catch(() => {});
    });
  }
  document.addEventListener("play", event => {
    if (!(event.target instanceof HTMLVideoElement) || event.target.paused) return;
    for (const video of document.querySelectorAll("video")) {
      if (video !== event.target && !video.paused) video.pause();
    }
  }, true);
}
