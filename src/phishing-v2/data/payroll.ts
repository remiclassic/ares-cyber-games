import { MESSAGES as V1_MESSAGES, ORG_REFERENCE, SCENARIO as V1_SCENARIO } from "../../phishing/data/messages";
import type { Message, Scenario, VerifyOptions } from "../sim/types";

// Scenario 1, "The Payroll Request": the eight v1 messages, unchanged, with what v2 needs
// added per message: the three ways to check it, the characters to mark in a look-alike
// address, and whether its tone points the wrong way. All fictional, .example only.
// Content is DRAFT and must be reviewed by SMEs before learners see it.

type Extra = Readonly<{ verify: VerifyOptions; highlight?: Readonly<Record<string, string>>; toneTrap?: boolean }>;

const EXTRAS: Readonly<Record<string, Extra>> = {
  "payroll-imitation": {
    verify: {
      trusted: "Ask the payroll desk through the intranet",
      reply: "Reply to the email and ask if it is real",
      inMessage: "Open the link and look for a contact page",
    },
    highlight: { sender: "acme-payrol1.example", link: "acme-payrol1.example" },
  },
  "payslip-notice": {
    verify: {
      trusted: "Open the PayCircle portal from the intranet",
      reply: "Reply to the notice and ask if it is real",
      inMessage: "Use the button in the notice to check",
    },
  },
  "bank-change-colleague": {
    verify: {
      trusted: "Call Dana on her number in the staff directory",
      reply: "Reply to Dana's email and ask her to confirm",
      inMessage: "Do as the email says and message when it is done",
      untrustedReply: "A reply came back within a minute: “Yes, it's me. Please go ahead.” Whoever controls the mailbox answers its mail, so the reply shows nothing about who sent the request.",
    },
  },
  "benefits-deadline": {
    verify: {
      trusted: "Open the benefits page from the intranet home page",
      reply: "Reply to the reminder and ask if it is real",
      inMessage: "Use the button in the reminder to check",
    },
    toneTrap: true,
  },
  "supplier-lookalike": {
    verify: {
      trusted: "Call Brightline on 555-0142, the number on file",
      reply: "Reply to the email and ask for confirmation",
      inMessage: "Open the attachment to see who it is from",
    },
    highlight: { sender: "frieght", replyTo: "fastpay-mailbox.example" },
    toneTrap: true,
  },
  "supplier-grammar": {
    verify: {
      trusted: "Check order PO-2291 in the purchasing system",
      reply: "Reply to the email and ask if it is real",
      inMessage: "Wait and see whether the driver arrives Thursday",
    },
    toneTrap: true,
  },
  "it-subdomain": {
    verify: {
      trusted: "Ask the helpdesk at helpdesk@acme.example",
      reply: "Reply to the alert and ask if it is real",
      inMessage: "Use the Review activity button to check",
    },
    highlight: { sender: "it-notices.example", link: "it-notices.example" },
    toneTrap: true,
  },
  "supplier-bank-change": {
    verify: {
      trusted: "Call Brightline on 555-0142, the number on file",
      reply: "Reply to the email and ask them to confirm",
      inMessage: "Use the contact details in the attached letter",
    },
  },
};

const messages: Message[] = V1_MESSAGES.map((message) => {
  const extra = EXTRAS[message.id];
  if (!extra) throw new Error(`No v2 details for message ${message.id}`);
  return {
    ...message,
    channel: "email",
    verify: extra.verify,
    toneTrap: extra.toneTrap,
    cues: message.cues.map((cue) => ({ ...cue, highlight: extra.highlight?.[cue.id] })),
  };
});

export const PAYROLL: Scenario = {
  id: "the-payroll-request",
  title: V1_SCENARIO.title,
  kicker: "Scenario 1 · Email",
  blurb: "Cover the operations inbox for a morning. Payroll notices, supplier mail and a request that will not wait.",
  inbox: V1_SCENARIO.inbox,
  channels: ["email"],
  brief: V1_SCENARIO.brief,
  reference: ORG_REFERENCE,
  messages,
};
