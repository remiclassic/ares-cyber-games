# SME review sheet — version 2 practices

Two practices have a second version: **Phishing Speed Drill v2** (`phishing-v2.html`) and **Network Defense v2: Contain the Breach** (`network-defense-v2.html`). Everything below is draft and shown to learners with a DRAFT CONTENT flag. Network Defense v2 is entirely fictional. Phishing Speed Drill v2 names real companies; see the note at the top of Part 1. Please mark each item ✅ / ✏️ (edit) / ❌.

The v1 sheets are in [SME_REVIEW.md](SME_REVIEW.md).

---

# Part 1 — Phishing Speed Drill v2

Content lives in `src/phishing-v2/data/` (`monday-inbox.ts` for scenario 1, `quarter-end.ts` for scenario 2). Rules and scoring are in `src/phishing-v2/sim/drill.ts`. The per-message tables in this part are generated from those files, so they match what learners see.

## Proposed learning objectives

By the end, learners should be able to:

1. Read the real sender (address, number or chat account) instead of the display name, and compare it with what is on file.
2. Check where a link or attachment really leads before acting on it.
3. Tell the three kinds of message apart: evidence shows it is malicious (report), evidence shows it is genuine (mark safe), or the message alone cannot settle it and acting on a fake would do harm (verify first).
4. Verify through a channel the organization already holds, and recognise that a reply, or contact details the message supplies, only reach the sender.
5. Treat tone (urgency, capitals, grammar, polish) as a reason to look closer, never as evidence either way.

## Real companies, invented everything else

At the product owner's request, Phishing Speed Drill v2 is set at **Circadence** (`circadence.com`) and uses **real, everyday companies** so that the practice matches a real inbox and is hard: Microsoft, DocuSign, PayPal, Amazon, Zoom, Verizon, ADP, Chase, Dell and Deloitte. No logos or brand artwork are used, only names in text.

- **Real:** the company names and the domains listed as official for each scenario.
- **Invented:** every person, every amount and order number, every phone number (all in the 555-01xx range), every look-alike domain, and every individual mailbox name that is not listed under "Sources checked" below.
- **Shown to learners:** a notice on the scenario picker and the debrief that this is a training simulation and that none of the companies is affiliated with it.

**Needs sign-off before learners see it:**

1. **Brand use.** Whoever owns legal review at Circadence should confirm that naming these companies in training content, and showing imitations of their mail, is acceptable. The game also uses "Geek Squad" as the made-up seller in the PayPal invoice scam, because that is what the real scam does.
2. **Circadence's own domain.** The learner's employer is Circadence, with invented staff (Dana Whitfield, Marisol Okafor, Henrik Vale, Tomas Brandt, Ines Carvalho at Deloitte). Please confirm no name collides with a real person at either firm, and that addresses such as `ap@circadence.com` and `it-helpdesk@circadence.com` are fine to show.
3. **Look-alike domains.** They were invented for this practice and have not been checked against domain registrations. Some may be registered by someone. They appear only as text; nothing in the game links out.
4. **Official domains go stale.** Each one should be re-checked before release and on a schedule afterwards.

### Sources checked for the official domains (November 2026)

| Claim in the game | Source | Notes |
|---|---|---|
| Microsoft account notices come from `accountprotection.microsoft.com` | [Microsoft Support: Can I trust email from the Microsoft account team?](https://support.microsoft.com/help/10636) | The link target `account.live.com` and the wording of the alert are from general knowledge of these notices, not from this page. |
| DocuSign envelopes come from `@docusign.net` or `@docusign.com` | [DocuSign trust alert](https://www.docusign.com/trust/alerts/update-5-9-2017-malicious-email-campaign) | The mailbox name `dse_NA4` follows the pattern users report; DocuSign also warns that `dse@docusign.net` itself gets spoofed. |
| Zoom's official mail comes from `no-reply@zoom.us` | [Zoom Trust and Safety communications](https://safety.zoom.us/tns-communications) | |
| PayPal mail comes from `paypal.com`, and scammers have sent fake invoices through PayPal's own systems from `service@paypal.com` | [PayPal: common email scams](https://www.paypal.com/an/security/common-scams), [Malwarebytes, December 2025](https://www.malwarebytes.com/blog/news/2025/12/paypal-closes-loophole-that-let-scammers-send-real-emails-with-fake-purchase-notices) | PayPal reported closing one such loophole in December 2025. The lesson (a real sender does not make the content true) still holds, but an SME should confirm the example is not out of date. |
| Chase fraud texts come from short code `28107` | [Chase: self-service text messages](https://www.chase.com/digital/resources/privacy-security/security/self-service-text-messages.html) | Chase lists 28107, 36640 and 72166 for fraud and account security. |

**Not checked against a source, from general knowledge only:** Chase email alerts from `no.reply.alerts@chase.com` and links to `secure.chase.com`; Amazon order mail from `auto-confirm@amazon.com`; the `*.onmicrosoft.com` tenant pattern and the External label in Teams; `circadence.sharepoint.com` and `circadence.zoom.us` as the patterns those services use for a customer's site; `www2.deloitte.com`. The Verizon, Dell and Deloitte mailbox names are illustrative.

## Decisions to confirm

- **Verify first asks "how".** After choosing Verify first the learner picks one of three ways to check: a trusted channel, a reply to the message, or the contact details the message gives. Only the trusted channel earns full credit. Is "a channel you already hold" the right rule to teach, in these words?
- **Checking through the sender.** If the sender is malicious this scores 0 ("You asked the sender"). If the sender is genuine it scores 30 ("Right instinct, wrong channel"). Is that split fair?
- **Reporting a request that needed a check.** Scores 40 when the check would have found it malicious and 0 when it was genuine. Same rule as v1.
- **A trusted check on a message the inbox had already settled.** Scores 40 (v1: 50). Lowered so that verifying everything stays under 60% of a perfect run in the nine-message scenario.
- **Genuine mail that looks wrong.** Four of the six legitimate messages are built to look like phishing: a Microsoft security alert from a long subdomain, DocuSign on `.net`, Zoom on `.us`, and a bank fraud text. Reporting them scores 0. Is that the right balance for beginners, or too punishing?
- **A genuine sender carrying a scam.** The PayPal invoice really comes from `service@paypal.com`, so the sender and link are marked "weak alone" and the evidence is the callback number and the fact that Circadence has no PayPal account. Authored as phishing to report. Agree?
- **The capital-I look-alike.** `deIoitte.com` is indistinguishable on screen. The Inspector adds the fact "The same domain in lower case: deioitte.com" so that the learner has a fair way to find it. Is that the right amount of help?
- **Text from an unknown number (scenario 2, messages 1 and 8).** The gift-card text is authored as phishing to report, because the number is not the CEO's and the request breaks a stated policy. The auditor's text from a personal phone is authored as "needs a check", because nothing in it contradicts what is on file. Is that distinction sound?
- **A real routing number.** The payroll message shows Chase's public routing number with an invented account ending, to make the point that correct bank details prove nothing. Acceptable?

## The four habits in the debrief

Each is measured only where the run gave a chance to show it (`habits()` in `sim/drill.ts`).

| Habit | Counts as a hit when | Advice shown |
|---|---|---|
| Read the real address | The message has a strong sender or reply-to cue, the decision was correct, and that cue was inspected first | Read the address or number itself and compare it with what is on file. A display name is only text, and a domain is read from the right. |
| Check where it leads | The message has a strong link or attachment cue, the decision was correct, and that cue was inspected first | Look at where a link really goes, and what an attachment really is, before deciding. |
| Verify on a channel you already trust | The message needed a check, or the learner chose to check, and the check went through the trusted channel | Check on a number or address you already held. A reply, or details the message supplies, only reach whoever sent it. |
| Don't let tone decide | The message's tone points the wrong way, the decision was correct, and no weak cue was used as evidence | Urgency, capitals and rough grammar are not evidence of phishing, and a calm, polished style is not evidence of safety. |

## Scenarios and messages

### Monday Inbox (`monday-inbox`)

Set at Circadence, covering ap@circadence.com. Brief shown to learners: "You're covering the accounts payable inbox at Circadence on a Monday morning. The mail comes from companies you deal with every day. Some of it is genuine and looks odd; some of it is fake and looks perfect."

**Domains treated as official:** `circadence.com`, `microsoft.com`, `microsoftonline.com`, `live.com`, `docusign.net`, `docusign.com`, `zoom.us`, `amazon.com`, `paypal.com`, `verizon.com`, `adp.com`

**On file (the reference panel)**

- **Circadence:** Staff email ends in @circadence.com · IT helpdesk: it-helpdesk@circadence.com. Password notices come from IT, never from a vendor · Dana Whitfield, Finance Manager: desk 555-0118 · Payroll runs in ADP (adp.com). Staff change their own bank details there; nobody does it for them by email
- **Official sending domains (IT allow-list):** Microsoft: microsoft.com, microsoftonline.com (sign-in), live.com (account pages) · DocuSign: docusign.net and docusign.com · Zoom: zoom.us. Circadence's Zoom site is circadence.zoom.us · Amazon: amazon.com · PayPal: paypal.com · Verizon: verizon.com
- **Accounts and open items:** Amazon orders are placed from purchasing@circadence.com, not this inbox · Circadence has no PayPal account · Out for signature this week: Dell Technologies purchase agreement renewal, sent by Legal · You hosted the Zoom call “Q3 Vendor Review” on Friday, with recording on · Verizon Business: account rep line 555-0142
- **Policy:** Read a domain from the right: the part just before .com or .net is who owns it · A change of bank or payment details is confirmed by phone, on a number on file, before it is actioned · Suspicious messages are reported, not deleted

**Messages**

#### 1. Your password expires today (`m365-password-expiry`)

- **Channel / batch:** Email · batch 1 · guided, untimed
- **From:** Microsoft 365 (`no-reply@microsoft365-passwordreset.com`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "Not a Microsoft domain, and the link ends somewhere else."
- **Ways to verify:** trusted: "Ask it-helpdesk@circadence.com from your own mail" · reply: "Reply to the notice and ask if it is real" · from the message: "Open the link and see whether it looks like Microsoft"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Microsoft 365; Address: no-reply@microsoft365-passwordreset.com | Read it from the right: the owner is microsoft365-passwordreset.com, a domain anyone could register. Microsoft's own mail ends in microsoft.com. |
| Link | strong | suspicious | Shown as: https://login.microsoftonline.com/; Goes to: https://login.microsoftonline.com.auth-renew.net/signin | The destination starts with Microsoft's real sign-in address, but it ends in auth-renew.net. Everything before that is just a label the owner chose. |
| Request | strong | suspicious | Asks you to sign in to “keep” your password; Says the mailbox will be suspended otherwise | Password notices at Circadence come from the IT helpdesk, not from a vendor, and nobody keeps a password by typing it into a link. |
| Tone | weak | weak | Deadline: today, 5:00 PM; Real Microsoft postal address in the footer | A deadline and a correct footer appear in real notices too, and a footer can be copied. Neither settles it; the addresses do. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The sender is microsoft365-passwordreset.com and the link ends in auth-renew.net. Neither belongs to Microsoft. |
| Mark safe | This imitated Microsoft. The page behind the link would have collected your Circadence password and then your sign-in code. |
| Verify first, trusted channel | You asked the IT helpdesk. No password was expiring. The check was safe, but the sender domain and the link had already settled it: report it so others are warned. |

#### 2. Microsoft account unusual sign-in activity (`microsoft-account-alert`)

- **Channel / batch:** Email · batch 1 · tone points the wrong way
- **From:** Microsoft account team (`account-security-noreply@accountprotection.microsoft.com`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "It looks like a phish, but every address is Microsoft's."
- **Ways to verify:** trusted: "Open your Microsoft account from your own bookmark" · reply: "Reply to the alert and ask if it is real" · from the message: "Use the button in the alert to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Microsoft account team; Address: account-security-noreply@accountprotection.microsoft.com | Read from the right, the owner is microsoft.com. “accountprotection” in front of it is a subdomain Microsoft set up for these notices. |
| Link | strong | matches | Shown as: Review recent activity; Goes to: https://account.live.com/Activity | live.com is on the allow-list as Microsoft's account site. An unfamiliar name isn't a wrong one: check it against what is on file. |
| Timing | strong | matches | Sign-in was today at 7:48 AM, from Denver; You set up your new laptop at 7:45 AM, in the Denver office | The sign-in it describes is your own, and the message asks you for nothing if that is the case. |
| Tone | weak | weak | Security warning; Long, unfamiliar sender address | Security alerts are the most imitated mail there is, so this one feels like phishing. A feeling isn't evidence; the domain and the link are. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real Microsoft alert about your own sign-in. Security teams lose time to false alarms; the sender domain, read from the right, was microsoft.com. |
| Mark safe | Legitimate. The sender ends in microsoft.com, the link goes to Microsoft's account site, and the sign-in was your own. |
| Verify first, trusted channel | You opened the account page from your own bookmark and saw the same sign-in. Safe, but the domain, the link and the timing had already settled it. |

#### 3. Quick favor before Friday's payroll (`payroll-change-colleague`)

- **Channel / batch:** Email · batch 1
- **From:** Dana Whitfield (`dana.whitfield@circadence.com`)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A bank change needs a phone check, whoever asks."
- **Ways to verify:** trusted: "Call Dana's desk line from the directory, 555-0118" · reply: "Reply to Dana's email and ask her to confirm" · from the message: "Do as the email says and confirm when it is done"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks you to change her direct deposit bank details; Wants it done before Friday's payroll run | A change of bank details is confirmed by phone on a number on file, whoever asks. Staff also change their own details in ADP. |
| Channel | strong | suspicious | Says she can't take calls; Asks you to action it from the email alone | The message steers you away from the one check that would settle it. |
| Sender | weak | weak | Display name: Dana Whitfield; Address: dana.whitfield@circadence.com; Directory: Finance Manager | The address is genuine, but a real address doesn't prove who is typing. Mailboxes get taken over. |
| Tone | weak | weak | Friendly and well written; A real bank and a real routing number | Good writing and correct details fit both a real colleague and a careful attacker. Routing numbers are public. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and it did turn out to be a mailbox takeover. But the address was real, so the inbox alone couldn't show that. The reliable step is a call to a number on file. |
| Mark safe | The address was real, but someone else was using the mailbox. Dana's pay would have gone to an account the attacker controls. |
| Verify first, trusted channel | You called Dana's desk line. She hadn't sent it: someone had signed in to her mailbox from another country overnight. IT locked the account and no pay moved. |
| Verify first, through the sender | A reply came back within a minute: “Yes, it's me. Please go ahead.” Whoever controls a mailbox answers its mail, so the reply shows nothing about who sent the request. |

#### 4. Complete with Docusign: Dell Technologies renewal 2027.pdf (`docusign-dell-renewal`)

- **Channel / batch:** Email · batch 2 · tone points the wrong way
- **From:** Marisol Okafor via Docusign (`dse_NA4@docusign.net`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "The .net looks wrong, but it is DocuSign's own domain."
- **Ways to verify:** trusted: "Go to docusign.com yourself and enter the security code" · reply: "Reply to the Docusign email and ask if it is real" · from the message: "Use the REVIEW DOCUMENT button to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Marisol Okafor via Docusign; Address: dse_NA4@docusign.net | docusign.net is on the allow-list: DocuSign really does send envelopes from its .net domain. Look-alikes change the name, such as docusgn.com. |
| Link | strong | matches | Shown as: REVIEW DOCUMENT; Goes to: https://na4.docusign.net/Signing/EmailStart.aspx | The destination ends in docusign.net, DocuSign's own signing site. |
| Open items | strong | matches | On file: the Dell renewal is out for signature this week; Sent by Legal, as the open-items list says | You were expecting exactly this envelope, from this team. An unexpected envelope would be a reason to check with the sender first. |
| Tone | weak | weak | Capitals: EXPIRES IN 48 HOURS; A .net address where you might expect .com | Urgency alone doesn't establish phishing, and an unfamiliar ending isn't a wrong one. Check the domain against what is on file. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was the real renewal from Legal. docusign.net is DocuSign's own sending domain; reporting it delayed a contract that expires in two days. |
| Mark safe | Legitimate. DocuSign sends from docusign.net, the link goes there too, and the envelope was expected. |
| Verify first, trusted channel | You asked Marisol in person and she confirmed it. Safe, but the domain and the open-items list had already settled it. |

#### 5. Invoice from Geek Squad Renewals (0092) (`paypal-real-sender-invoice`)

- **Channel / batch:** Email · batch 2 · tone points the wrong way
- **From:** service@paypal.com (`service@paypal.com`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "A real PayPal email carrying a scammer's invoice and phone number."
- **Ways to verify:** trusted: "Type paypal.com yourself and look for the charge" · reply: "Reply to the email and dispute the charge" · from the message: "Call 555-0147, the billing desk in the note"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Account | strong | suspicious | On file: Circadence has no PayPal account; No such protection plan appears in the open items | With no PayPal account there is nothing that could be debited. The invoice is a request for money, not a record of a charge. |
| Seller's note | strong | suspicious | Says to call 555-0147 to cancel and get a refund; The note is free text typed by whoever created the invoice | The trap is the phone number. The “billing desk” asks for remote access or card details. PayPal disputes are made on paypal.com, never by calling a number in a note. |
| Sender | weak | weak | Address: service@paypal.com; The message really was sent by PayPal's systems | The sender is genuine, and that is the trick: anyone with a PayPal account can make PayPal email an invoice to anyone. A real sender doesn't make the content true. |
| Link | weak | weak | Shown as: View and Pay Invoice; Goes to: https://www.paypal.com/invoice/p/#0092 | The link is real too. It leads to a real invoice that a scammer created, so a correct link can't clear this message. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The sender and link are genuine PayPal, but Circadence has no PayPal account and the seller's note pushes you to call a number. That number is the scam. |
| Mark safe | The sender was real, so it looked safe. Calling 555-0147 would have reached a fake billing desk asking for remote access and a card number. |
| Verify first, trusted channel | You signed in at paypal.com yourself: no account, no charge. Safe, but the reference and the callback number had already settled it. Report it so others don't call. |
| Verify first, through the sender | A calm agent confirmed the charge and offered a refund once you installed their support tool. The number came from the invoice note, so you were talking to whoever wrote it. |

#### 6. Your Amazon.com order of “Apple MacBook Pro 16”…” (`amazon-homoglyph-order`)

- **Channel / batch:** Email · batch 2
- **From:** Amazon.com (`auto-confirm@arnazon.com`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "arnazon.com: an r and an n posing as an m."
- **Ways to verify:** trusted: "Ask purchasing to look in the real Amazon account" · reply: "Reply to the confirmation and say it is not yours" · from the message: "Use the cancel button to stop the order"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Amazon.com; Address: auto-confirm@arnazon.com; Letter by letter: a-r-n-a-z-o-n | The domain is arnazon.com: an r and an n side by side read as an m. Spell a domain out letter by letter when money is involved. |
| Link | strong | suspicious | Shown as: https://www.amazon.com/gp/css/order-history; Goes to: https://www.amazon.com.order-cancel.co/signin | The destination ends in order-cancel.co. The amazon.com at the front is only a label on someone else's domain. |
| Account | strong | suspicious | On file: Amazon orders are placed from purchasing@circadence.com; This inbox has never placed an order | An order confirmation to an inbox that doesn't order is meant to alarm you into clicking “cancel”. |
| Tone | weak | weak | Looks exactly like a real confirmation; No threats, no deadline | A perfect copy of the layout proves nothing. Layouts are the easiest thing to copy. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The sender is arnazon.com and the cancel link ends in order-cancel.co. The expensive order is bait. |
| Mark safe | This imitated Amazon. The “cancel order” page would have taken an Amazon sign-in and then a card number to “verify” the refund. |
| Verify first, trusted channel | Purchasing checked the real Amazon account: no such order. Safe, but the sender domain was already in front of you. Report it. |

#### 7. Cloud Recording - Q3 Vendor Review is now available (`zoom-recording-ready`)

- **Channel / batch:** Email · batch 3 · tone points the wrong way
- **From:** Zoom (`no-reply@zoom.us`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "zoom.us is the real Zoom, and it is your own recording."
- **Ways to verify:** trusted: "Sign in to Zoom from your own bookmark" · reply: "Reply to the notice and ask if it is real" · from the message: "Use the link in the notice to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Zoom; Address: no-reply@zoom.us | zoom.us is on the allow-list: Zoom's official mail comes from its .us domain, not from zoom.com. |
| Link | strong | matches | Shown as: https://circadence.zoom.us/rec/share/Qv3-vendor-review; Goes to: https://circadence.zoom.us/rec/share/Qv3-vendor-review | The link goes where it says, and circadence.zoom.us is Circadence's own Zoom site on file. |
| Meeting | strong | matches | On file: you hosted “Q3 Vendor Review” on Friday; Recording was switched on | It describes a recording you made, and it only tells you where it is. |
| Tone | weak | weak | A passcode sent in the email; A .us address where you might expect .com | A passcode in an email and an unusual ending both feel wrong. Neither is evidence; compare the domain with what is on file. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real notice about your own recording. zoom.us is Zoom's official domain; an unusual ending is not a look-alike. |
| Mark safe | Legitimate. Zoom sends from zoom.us, the link is Circadence's own Zoom site, and you hosted that meeting. |
| Verify first, trusted channel | You signed in to Zoom from your bookmark and found the recording. Safe, but sender, link and meeting had already matched. |

#### 8. Updated remittance details effective December 1 (`verizon-remit-change`)

- **Channel / batch:** Email · batch 3
- **From:** Verizon Business Billing (`business.billing@verizon.com`)
- **Authored truth:** Needs a check; the check finds it legitimate. **Best response:** Verify first. Headline: "A payment change needs a phone check, even from a household name."
- **Ways to verify:** trusted: "Call the Verizon account rep on 555-0142, the number on file" · reply: "Reply to the email and ask them to confirm" · from the message: "Use the contact details in the attached notice"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks you to change the bank account Circadence pays; Takes effect December 1 | A change of payment details is confirmed by phone on a number on file before it is actioned, however big the company. |
| Supplier record | strong | matches | Verizon Business is a supplier on file, account 7204-1188; Invites you to call the number you already hold | A real supplier with a plausible request is a reason to check, not to report. Only the phone call settles it. |
| Sender | weak | weak | Display name: Verizon Business Billing; Address: business.billing@verizon.com | The domain is Verizon's, but a matching address can't confirm a payment change. Addresses can be spoofed and mailboxes taken over. |
| Tone | weak | weak | Polite and unhurried; Generic greeting | Tone fits both a real billing team and a patient attacker. |

| Response | Feedback shown |
|---|---|
| Report phishing | This turned out to be a real change. Reporting it left December's payment going to a closed account. Unusual isn't the same as malicious: the call on file would have settled it. |
| Mark safe | The change happened to be real, but you had no way to know that from the inbox. Skipping the phone check is exactly how payment fraud succeeds. |
| Verify first, trusted channel | You called the account rep on 555-0142. The change was real, and it was logged against the call before the vendor record was updated. |

### Quarter-End Close (`quarter-end-close`)

Set at Circadence, covering ap@circadence.com. Brief shown to learners: "It's the last week of the quarter and you're covering the finance desk at Circadence: the accounts payable inbox, the work phone and Microsoft Teams. Payments are due, Deloitte's auditors arrive Friday, and not everyone asking for something is who they say they are."

**Domains treated as official:** `circadence.com`, `chase.com`, `microsoft.com`, `sharepoint.com`, `dell.com`, `deloitte.com`

**On file (the reference panel)**

- **Circadence people:** Staff email ends in @circadence.com. In Teams, anyone outside Circadence carries an External label · Henrik Vale, CEO: directory mobile 555-0104 · Marisol Okafor, CFO: desk 555-0110 · Tomas Brandt, Accounts Payable lead · IT helpdesk: it-helpdesk@circadence.com. IT never asks for a sign-in code
- **Bank and payments:** Bank: Chase (chase.com). Fraud texts come from 28107, ask only for YES or NO, and never contain links · Statements are ready on the 1st of the month · Payments are approved in Chase online banking, opened from your bookmark · Approved today: Dell Technologies, $12,400.00 by ACH
- **Official domains (IT allow-list):** Microsoft 365: microsoft.com, sharepoint.com. Circadence's files live at circadence.sharepoint.com · Dell Technologies (supplier): dell.com · accounts receivable 555-0142 · Deloitte (year-end auditors): deloitte.com · engagement office 555-0177 · lead: Ines Carvalho
- **Policy:** A new payee, a change of bank details or an urgent payment is confirmed by phone, using a number on file, before it is actioned · Executives never ask for purchases or gift cards by text or chat · Financial reports go to auditors through their firm address only · Suspicious messages are reported, not deleted

**Messages**

#### 1. Text from 555-0199 (`ceo-gift-cards`)

- **Channel / batch:** Text · batch 1 · guided, untimed
- **From:** Unknown number (`555-0199`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "Not Henrik's number, and executives never ask for gift cards by text."
- **Ways to verify:** trusted: "Call Henrik's directory mobile, 555-0104" · reply: "Text back and ask if it is really him" · from the message: "Call 555-0199, the number that texted"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Number: 555-0199; Not saved in the staff directory; Says it is Henrik (CEO) | Henrik's directory mobile is 555-0104. Anyone can type a name into a text; the number is what you can check. |
| Request | strong | suspicious | Asks you to buy 6 Apple gift cards on the company card; Wants photos of the codes sent by text | Executives never ask for purchases or gift cards by text. Gift card codes are cash that cannot be traced or recalled. |
| Channel | strong | suspicious | Says he cannot talk; Asks you to keep it secret | The message closes off every way of checking it: no call, and nobody else to ask. |
| Tone | weak | weak | Friendly and familiar; Deadline: 3 PM | A busy executive might write exactly like this. The tone doesn't settle it; the number and the request do. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The number isn't Henrik's, the request breaks policy, and the message tries to stop you checking. |
| Mark safe | This was not Henrik. The number wasn't his, and gift card codes sent by text cannot be recovered. The company card would have been charged $3,000. |
| Verify first, trusted channel | You called Henrik's directory mobile after the session. He had sent nothing. The check was safe, but the number and the request had already settled it: report it so others are warned. |
| Verify first, through the sender | The answer came at once: “Yes it's me. Hurry, please.” The number that texted you is answered by whoever sent the text. |

#### 2. Your September statement is ready (`bank-statement`)

- **Channel / batch:** Email · batch 1 · tone points the wrong way
- **From:** Chase (`no.reply.alerts@chase.com`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Sender, link and timing all match the bank on file."
- **Ways to verify:** trusted: "Sign in at chase.com from your usual bookmark" · reply: "Reply to the notice and ask if it is real" · from the message: "Use the button in the notice to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Chase; Address: no.reply.alerts@chase.com | The owner is chase.com, the bank on file. The dots before the @ are just part of the mailbox name. |
| Link | strong | matches | Shown as: See statement; Goes to: https://secure.chase.com/web/auth/dashboard | The destination ends in chase.com. “secure” in front of it is a subdomain the bank chose. |
| Timing | strong | matches | Received on the 1st; Notice only; nothing to send, approve or change | Statements are expected on the 1st, and the notice asks for nothing. |
| Tone | weak | weak | External sender; Generic greeting, mentions a bank account | Mail about a bank account feels risky, but that feeling isn't evidence. The addresses are. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real statement notice. Mail that mentions a bank isn't suspicious for that reason alone; the sender, link and timing all matched. False alarms slow down real work. |
| Mark safe | Legitimate. The sender and link both end in chase.com, and statements arrive on the 1st. |
| Verify first, trusted channel | You signed in at chase.com from your bookmark and the statement was there. Safe, but nothing here needed a check: sender, link and timing all match what is on file. |

#### 3. Confidential: payment needed today (`cfo-wire`)

- **Channel / batch:** Email · batch 1
- **From:** Marisol Okafor (`marisol.okafor@circadence.com`)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A new payee needs a phone check, even when the CFO asks."
- **Ways to verify:** trusted: "Call Marisol's desk line from the directory, 555-0110" · reply: "Reply to her email and ask her to confirm" · from the message: "Do as the email says and confirm when it has gone"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks for a $48,200.00 wire to a payee not on file; Wants it sent today | A new payee and an urgent payment both need a phone confirmation on a number on file, whoever asks. |
| Channel | strong | suspicious | Says she cannot take calls; Asks you to skip the second approver and tell nobody | The message asks you to drop the two controls that would catch a fraud: the phone check and the second approver. |
| Sender | weak | weak | Display name: Marisol Okafor; Address: marisol.okafor@circadence.com; Directory: Chief Financial Officer | The address is genuine, but a real address doesn't prove who is typing. Mailboxes get taken over. |
| Tone | weak | weak | Confident and brief; Deadline: 2 PM | This is how a busy CFO writes, and how someone imitating one writes. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and it did turn out to be a mailbox takeover. But the address was real, so the inbox alone couldn't show that. The reliable step is a call to a number on file. |
| Mark safe | The address was real, but someone else was using the mailbox. $48,200.00 would have gone to an account the attacker controls. A new payee always gets a phone check. |
| Verify first, trusted channel | You called Marisol's desk line from the directory. She was in the office, not on a flight, and had sent nothing. IT found a forwarding rule in her mailbox and locked the account. No payment moved. |
| Verify first, through the sender | A reply came back in under a minute: “Confirmed, please send it now.” Whoever controls a mailbox answers its mail, so a reply shows nothing about who sent the request. |

#### 4. Direct message from IT Support Desk (`teams-it-code`)

- **Channel / batch:** Teams chat · batch 2 · tone points the wrong way
- **From:** IT Support Desk (`it-support@circadence-helpdesk.onmicrosoft.com`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "An outside Teams account asking for your sign-in code."
- **Ways to verify:** trusted: "Email it-helpdesk@circadence.com from your own mail" · reply: "Ask in the chat whether they are really IT" · from the message: "Send the code, then check with IT afterwards"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: IT Support Desk; Account: it-support@circadence-helpdesk.onmicrosoft.com; Label: External | The External label means this account is outside Circadence. Its domain is circadence-helpdesk.onmicrosoft.com: anyone can create a Microsoft 365 tenant with a name like that for free. |
| Request | strong | suspicious | Asks you to read out the code from Microsoft Authenticator; Says they triggered the sign-in request themselves | IT never asks for a sign-in code. A code that arrives when someone else signs in is the last thing between them and your account. |
| Timing | strong | suspicious | You did not open a helpdesk ticket; An Authenticator prompt you didn't start appeared one minute ago | You didn't ask for help, and a prompt you didn't start means someone already has your password and is signing in now. |
| Tone | weak | weak | Helpful and casual; Two-minute deadline | Real helpdesk staff are friendly and quick too. The tone tells you nothing; the label and the request do. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The account is external, IT never asks for a code, and the prompt you received means someone is trying to sign in as you. Security reset your password. |
| Mark safe | This was not Circadence IT. With the code, the sender would have finished signing in as you, just before the quarter-end close. |
| Verify first, trusted channel | You emailed it-helpdesk@circadence.com. They had no ticket and no such agent. The check was safe, but the External label and the request for a code had already settled it. |
| Verify first, through the sender | They answered straight away: “Of course! Employee ID 4471. The code, please?” Anyone can type an ID number into a chat. |

#### 5. Quarter-End Close channel: checklist due Thursday (`teams-close-reminder`)

- **Channel / batch:** Teams chat · batch 2 · tone points the wrong way
- **From:** Tomas Brandt (`tomas.brandt@circadence.com`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Loud, but the account and the link are Circadence's own."
- **Ways to verify:** trusted: "Open the checklist from the channel's Files tab yourself" · reply: "Ask Tomas in the channel whether it is really him" · from the message: "Use the link in the message to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Tomas Brandt; Account: tomas.brandt@circadence.com; No External label · Accounts Payable lead | A circadence.com account with no External label, matching the directory and posting in the team's own channel. |
| Link | strong | matches | Shown as: Close checklist Q3.xlsx; Goes to: https://circadence.sharepoint.com/sites/finance/Shared%20Documents/Close%20checklist%20Q3.xlsx | The destination is circadence.sharepoint.com, Circadence's own file site on the allow-list. A look-alike would put a different name in front of sharepoint.com, or a different ending after it. |
| Tone | weak | weak | Capitals: LAST CALL, THURSDAY NOON; Says there are no extensions | Urgency alone doesn't establish phishing. Real deadlines are urgent too; check who sent it and where it leads. |
| Request | weak | weak | Asks you to update a checklist in SharePoint; No payment, password or code asked for | A routine request fits a real reminder, but attackers copy routine requests. The account and the link carry the weight. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real reminder from the Accounts Payable lead. Capitals and a hard deadline felt pushy, but urgency alone doesn't establish phishing. |
| Mark safe | Legitimate. The account is internal and matches the directory, and the file is on Circadence's own SharePoint. |
| Verify first, trusted channel | You opened the checklist from the Files tab yourself and it was there. Safe, but the account and the link had already settled it. |

#### 6. Text from 28107 (`bank-text-alert`)

- **Channel / batch:** Text · batch 2 · tone points the wrong way
- **From:** 28107 (`28107`)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "The bank's own number, a payment you know, and only YES or NO."
- **Ways to verify:** trusted: "Sign in at chase.com from your bookmark and look at the payment" · reply: "Text back and ask if the alert is real" · from the message: "Search the web for the number 28107"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Number: 28107 (a five-digit short code); On file: Chase fraud texts come from 28107 | 28107 is the bank's fraud-alert number on file. A look-alike would come from an ordinary ten-digit number. |
| Payment | strong | matches | $12,400.00 by ACH to Dell Technologies; On file: this payment was approved today | The amount, the payee and the method match a payment that was approved this morning. |
| Request | strong | matches | Asks only for YES or NO; No link, no number to call, no code or password wanted | A real fraud check asks one question you can answer in the text. A fake one sends you to a link or a phone number. |
| Tone | weak | weak | The word FRAUD, in an unexpected text about money; Wants an answer | A fraud text is alarming by design, and smishing copies the style. Alarm isn't evidence; the number and the payment are. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was the bank's real fraud check on a payment you approved. Ignoring it left the Dell payment on hold past its due date. |
| Mark safe | Legitimate. It came from the bank's fraud number, matches a payment approved today, and asks only YES or NO. Answering YES releases the payment. |
| Verify first, trusted channel | You signed in at chase.com from your bookmark and saw the same payment waiting on confirmation. Safe, but the number and the payment already matched what is on file. |

#### 7. Year-end audit: bank confirmation needed (`auditor-lookalike`)

- **Channel / batch:** Email · batch 3 · tone points the wrong way
- **From:** Ines Carvalho (Deloitte) (`ines.carvalho@deIoitte.com`)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "A capital I posing as an l, and a link that ends somewhere else."
- **Ways to verify:** trusted: "Call the Deloitte engagement office on 555-0177, the number on file" · reply: "Reply to the email and ask Ines to confirm" · from the message: "Open the portal and look for a contact number"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Ines Carvalho (Deloitte); Address: ines.carvalho@deIoitte.com; The same domain in lower case: deioitte.com | The third letter is a capital I, not a lower-case L. On screen the two look the same; put into lower case the domain is deioitte.com, which is not the firm on file. |
| Link | strong | suspicious | Shown as: https://www2.deloitte.com/us/audit-confirm; Goes to: https://deloitte.audit-confirmations.com/us/login | The text shows the real firm's address, but the destination ends in audit-confirmations.com. “deloitte” there is only a subdomain. |
| Request | strong | suspicious | Asks you to enter online banking details on the auditor's site; Reason given: read-only bank confirmation | Auditors confirm balances with the bank themselves. Nobody outside Circadence needs your banking sign-in. |
| Tone | weak | weak | Professional and precise; Names the real audit lead and the real start date | Names and dates can be looked up. Getting the details right shows the sender did research, not that they are genuine. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The sender is deioitte.com written with a capital I, the link ends in audit-confirmations.com, and no auditor needs your banking sign-in. |
| Mark safe | This imitated the real auditors. The domain was deioitte.com with a capital I, and the portal would have captured Circadence's online banking sign-in. |
| Verify first, trusted channel | You called the Deloitte engagement office on 555-0177. They had sent nothing of the kind. Safe, but the link's real destination was already in front of you: report it. |

#### 8. Text from 555-0163 (`auditor-personal-phone`)

- **Channel / batch:** Text · batch 3
- **From:** Unknown number (`555-0163`)
- **Authored truth:** Needs a check; the check finds it legitimate. **Best response:** Verify first. Headline: "Unknown number, unusual address: check with the office on file."
- **Ways to verify:** trusted: "Call the Deloitte engagement office on 555-0177, the number on file" · reply: "Text back and ask her to prove who she is" · from the message: "Call 555-0163, the number that texted"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | policy | Number: 555-0163; Not on file for Deloitte (engagement office: 555-0177); Says she is the audit lead | The name is right but the number is unknown. That doesn't show it is fake; it shows the text alone can't tell you who sent it. |
| Request | strong | policy | Asks for the September trial balance; To be sent to ines.carvalho.cpa@gmail.com | Financial reports go to auditors through their firm address only. Sending this one elsewhere needs a check first. |
| Channel | weak | weak | Invites you to call the office number you already hold; Knows the audit is under way | Inviting a check is a good sign, but an attacker can write the same sentence. It only counts once you make the call. |
| Tone | weak | weak | Apologetic and unhurried; Gives a reason for the odd channel | A plausible story fits a real auditor having a bad morning, and a patient attacker. |

| Response | Feedback shown |
|---|---|
| Report phishing | This turned out to be the real audit lead having a bad morning. Reporting it held up the audit by a day. Unusual isn't the same as malicious: one call to the office on file would have settled it. |
| Mark safe | It happened to be the real Ines, but you had no way to know that from a text. Company financials went to a personal Gmail address outside the audit firm, which is a policy breach either way. |
| Verify first, trusted channel | You called the Deloitte engagement office on 555-0177. They put Ines on: her laptop really had failed. She asked you to send the report to her firm address, which she could read on a borrowed machine. Nothing went to the personal address. |
| Verify first, through the sender | She answered and sounded convincing. This time it really was Ines, but a call to the number that texted you only ever reaches whoever sent the text. |

#### 9. RE: Invoice 4502, updated remittance details (`supplier-thread-hijack`)

- **Channel / batch:** Email · batch 3
- **From:** Dell Technologies Accounts Receivable (`us_ar_collections@dell.com`)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A bank change inside a real thread still needs the number on file."
- **Ways to verify:** trusted: "Call Dell accounts receivable on 555-0142, the number on file" · reply: "Reply in the thread and ask them to confirm" · from the message: "Call 555-0188, the direct line in the signature"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks you to pay invoice 4502 to a different bank account; Payment is due Friday | A change of bank details is confirmed by phone, on the number on file, before it is actioned. |
| Phone number | strong | suspicious | Signature gives a direct line: 555-0188; Number on file for Dell accounts receivable: 555-0142 | The message supplies its own number for you to check with. A check only counts on a number you already held. |
| Sender | weak | weak | Display name: Dell Technologies Accounts Receivable; Address: us_ar_collections@dell.com; Replies inside a real thread about invoice 4502 | The domain and the thread are genuine. That is what a taken-over mailbox looks like, even at a household name, so neither can confirm a payment change. |
| Tone | weak | weak | Polite and routine; Gives a business reason | Tone fits both a real supplier and someone reading the supplier's mail. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and the mailbox had indeed been taken over. But the domain and the thread were real, so the inbox alone couldn't show that. The call to the number on file is what settles it. |
| Mark safe | The thread was real, but the mailbox had been taken over. $18,960.00 would have gone to the attacker's account, and Dell would still be owed. |
| Verify first, trusted channel | You called Dell accounts receivable on 555-0142. They had sent nothing and their bank details had not changed: someone was reading and answering that mailbox. Friday's payment went to the account on file. |
| Verify first, through the sender | A friendly voice confirmed the new account straight away. The number came from the message, so you were talking to whoever wrote it. |


---

# Part 2 — Network Defense v2: "Contain the Breach"

All content lives in `src/network-defense-v2/data/scenario.ts`. Rules are in `src/network-defense-v2/sim/` (`policy.ts`, `engine.ts`, `explain.ts`, `scoring.ts`).

## Proposed learning objectives

By the end, learners should be able to:

1. Choose a scoped access restriction instead of blocking everything. *(Round 1)*
2. Explain that a control only acts on traffic that passes through it: a gateway rule cannot stop traffic that starts inside. *(Round 2, checkpoint 1)*
3. Explain the purpose of segmentation: limiting what a device inside the network can reach, so only what is needed crosses the boundary. *(Round 2, checkpoint 2.)* This is objective 4 in the v1 sheet, listed there as not covered yet.
4. Place a boundary so that the thing to protect and the threat are on different sides, and allow only the flows the policy approves. *(Round 2)*
5. Recognise that a recovery route which bypasses a boundary removes the protection, and prefer the route that keeps the control in the path. *(Round 3)*

## Model simplifications to confirm

- **Gateway rules:** any matching DENY denies; otherwise any matching ALLOW allows; otherwise deny. Same as v1 (real firewalls usually use ordered first-match). Rules have a source and a service; the destination is always Finance.
- **The Gateway sees only traffic that enters from outside.** Traffic from the office floor goes Office Floor → Core Switch → Finance and is never evaluated by Gateway rules.
- **Segment:** a boundary with a "segment gate" on every link that crosses it. A request entering the segment is stopped unless its source is inside the segment or it is on the crossing list (an allow list; default deny). Is a single allow list per boundary an acceptable picture of segmentation for beginners (VLAN plus ACL, or an internal firewall)?
- **Boundary choices:** "Finance only" or "Finance + Office floor". With the second, the kiosk shares the segment with Finance and is never checked. This is the intended lesson about where a boundary goes.
- **Crossing list items are whole flows** (a source and its service), not ports or addresses.
- **Patch cable:** the cheaper backup route is a direct cable from the office floor into the Finance rack that does not pass a segment gate. Is "a cable that bypasses the boundary" a fair stand-in for real-world shortcuts (an unmanaged switch, a second network card, a flat VLAN)?
- **Compromised kiosk:** its traffic is prohibited by policy, and the game never says "malware". Evidence says it began probing Finance hosts overnight after an unknown USB device was plugged in.
- **Score:** every wave counts, including waves replayed after a setback, so a request that got through is not erased by a retry. Requests lost for want of a route count against service, not security.

## Organization policy shown to learners

1. Approved suppliers may use the Finance invoice portal.
2. Finance staff may use the ledger from their own PCs.
3. Admin consoles and file shares in Finance are for Finance administrators only.
4. Anything else is not permitted, whether it starts outside or inside.

Approved lists shown: Northwind Supply, 203.0.113.10 (approved supplier); 10.20.0.31 (Finance staff PC, accounts clerk).

## Traffic and evidence text

Evidence never classifies; the learner marks each inspected source "Fits policy" or "Breaks policy". Addresses are from documentation ranges (RFC 5737) or private ranges.

| Source | Authored truth | Evidence shown on inspect |
|---|---|---|
| Northwind Supply, 203.0.113.10 → Invoice portal (HTTPS 443) | Permitted | Registered to Northwind Supply · on the approved supplier list · destination Finance, invoice portal · one invoice upload every few seconds during business hours |
| Finance clerk PC, 10.20.0.31 → Ledger app (HTTPS 8443) | Permitted | A PC on the office floor, assigned to the accounts clerk · destination Finance, ledger app · signed in with the clerk's own account and a second factor at 08:41 · path Office Floor, Core Switch, Finance; does not pass the Gateway |
| Unrecognized host, 198.51.100.77 or .23 → Admin console (SSH 22) or Remote desktop admin (RDP 3389), by variation | Prohibited | On no approved list and outside the company network · destination Finance, admin console · repeated sign-in attempts, each with a different username |
| Front desk kiosk, 10.20.0.77 → File share (SMB 445) or admin console, by variation | Prohibited | The visitor sign-in screen at the front desk, on the office floor · destination Finance · has no task that involves Finance · began probing Finance hosts at 02:14, after an unknown USB device was plugged in · path Office Floor, Core Switch, Finance; does not pass the Gateway |

## Rounds

| Round | Situation shown | Tools | Reference answer ("What would have worked") |
|---|---|---|---|
| 1 · Scope the rule | Two outside sources are sending requests to Finance. The Gateway still has a legacy rule that allows everything. | Inspect, Gateway rule | One narrow rule at the Gateway: DENY the unrecognized host (or any source) on the admin console. Northwind's invoices keep matching the allow rule. |
| 2 · Segment | Overnight, the front desk kiosk on the office floor started sending requests to Finance. Northwind and the Finance clerk are working as usual. | Inspect, Gateway rule, Segment | A segment around Finance only, with Northwind Supply and the Finance clerk PC on the crossing list. The kiosk stays outside the boundary and is stopped at the gate. |
| 3 · Recover safely | The Core–Finance link has failed. Nothing can reach Finance until another route carries the traffic. The kiosk is still trying. | Inspect, Gateway rule, Segment, Backup route | The route through the Backup Relay. It enters Finance at a segment gate, so the crossing list still applies. The patch cable enters Finance without passing a gate. |

A round succeeds when no prohibited request is delivered and at least 80% of approved requests are. A failed wave gives 30 action points to repair, up to three waves per round.

## Mistakes and their explanations

| Mistake | Explanation shown (abridged) |
|---|---|
| Round 1, no rule | The unrecognized host reached Finance's admin console N times. The legacy rule allows everything, and policy keeps admin consoles for Finance administrators only. |
| Round 1, ALLOW rule only | An ALLOW rule doesn't stop anything while the legacy allow-all rule is in place: a request only needs one ALLOW to match. |
| Round 1, DENY that misses | Your DENY rule doesn't match its requests, so the legacy allow-all rule let them in. |
| DENY Any source → Any service | Blocked all outside access, including Northwind Supply's approved requests. Narrow the rule to the access the policy forbids. |
| DENY that also catches the supplier | Your rule also caught Northwind Supply, which the policy approves. Narrow the rule so it matches only the prohibited access. |
| Legacy rule removed, nothing allowed | Approved requests were denied at the Gateway: with no ALLOW rule that matches them, they hit the default deny. |
| Round 2, no segment | The kiosk reached Finance N times. Nothing stands between the office floor and Finance: every device inside can reach it. |
| Round 2, Gateway rule naming the kiosk | Your Gateway rule fits the kiosk on paper, but the kiosk never crosses the Gateway, so the rule never saw its traffic. |
| Boundary around Finance + Office floor | A segment only controls what crosses its edge. Your boundary has the office floor inside it with Finance, so the kiosk was never checked. |
| Kiosk ticked on the crossing list | It is ticked on the segment's crossing list, so the gate let it through. |
| Clerk or supplier not ticked | Approved requests were stopped at the segment gate: the source is not on the crossing list. Segmenting everything off stops approved work as well as the attack. |
| Round 3, no backup route | Requests were lost: no working route reaches Finance while the Core–Finance link is down. |
| Round 3, patch cable | The patch cable enters Finance without passing a segment gate, so traffic from the office floor walked around your boundary. |

## Reasoning checkpoints (learning evidence only, options shuffled)

**After round 2: "Why couldn't a Gateway rule stop the kiosk?"**

| Option | Correct | Feedback |
|---|---|---|
| The kiosk's traffic starts inside the network and never crosses the Gateway. | ✔ | A control only acts on traffic that passes through it. The Gateway sits between outside and inside, and the kiosk was already inside. |
| The rule wasn't strict enough. A DENY for every source would have worked. | | Even DENY Any at the Gateway never sees the kiosk. It would only stop the supplier. |
| Devices on the office floor are trusted, so rules don't apply to them. | | Nothing made the kiosk trusted. It simply had an open path. Being inside is a location, not permission. |

**After round 3: "What is a segment for?"**

| Option | Correct | Feedback |
|---|---|---|
| Limiting what a device inside the network can reach, so only what is needed crosses the boundary. | ✔ | When one device inside is compromised, the boundary keeps it away from everything it has no reason to reach. |
| Making traffic to Finance faster by giving it its own path. | | A segment is a control, not a shortcut. The quicker cable in round 3 is exactly what went around it. |
| Replacing the Gateway, so outside traffic is checked only once. | | The two do different jobs. The Gateway checks what enters from outside; the segment checks what crosses to Finance from anywhere. |
| Marking the traffic inside it as trusted. | | A segment doesn't make anything trustworthy. It decides what may cross its edge, and whatever shares the inside with Finance is not checked at all. |

## Mission connection

The intro and mission screens are placeholders. They must be rewritten against the selected module's objectives, as for v1.

---

# Part 3 — Network Defense v3: simplified interface and quick rounds

v3 (`network-defense-v3.html`) keeps v2's rules, policy, traffic, rounds, explanations and checkpoints (part 2 above) and changes how they are shown. Only the items below are new content. They live in `src/network-defense-v3/data/scenario.ts` (chips, policy lines per source) and `src/network-defense-v3/data/quick.ts` (quick rounds).

## Decisions to confirm

- **Policy shown per round.** The panel shows only the policy lines that apply to the sources in the round, with "Show full policy" for the rest. Is anything lost when a learner does not see the whole policy up front?
- **Evidence as chips.** Inspecting a source shows four short chips; the full v2 sentences are behind "More detail". The chips must stay neutral facts. Do any of them read as a verdict?
- **Quick rounds start mid-story.** "Segment" starts with the Gateway rule already in place, and "Recover safely" with the rule and the correct segment in place. Sources from earlier rounds start already inspected and judged. Is that a fair starting point for someone who has not played the earlier rounds?
- **No reasoning checkpoint in a quick round.** The one-line takeaway stands in for it.

## Evidence chips

| Source | Who | From | Wants | Pattern |
|---|---|---|---|---|
| Northwind Supply | Northwind Supply, on the approved supplier list | Outside · 203.0.113.10 | Invoice portal (HTTPS 443) | One upload every few seconds, business hours |
| Finance clerk PC | The accounts clerk's own PC | Inside · Office Floor · 10.20.0.31 | Ledger app (HTTPS 8443) | Signed in with a second factor at 08:41 |
| Unrecognized host | On no approved list | Outside · 198.51.100.77 or .23 | Admin console (SSH 22) or Remote desktop admin (RDP 3389) | Repeated sign-ins, a different username each time |
| Front desk kiosk | Front desk visitor screen, no task in Finance | Inside · Office Floor · 10.20.0.77 | File share (SMB 445) or admin console | Probing since 02:14, after an unknown USB device |

## Quick rounds

| Puzzle | Already in place | Brief shown before play | Takeaway shown after |
|---|---|---|---|
| Scope the rule | Nothing | Two outside sources are sending requests to Finance. The Gateway still has an old rule that lets everything in. Stop what the policy forbids and keep approved work arriving. | A narrow rule stops the access the policy forbids and leaves approved work flowing. |
| Segment | A Gateway rule already denies the unrecognized host. | A kiosk on the office floor has started sending requests to Finance. The Gateway already stops the outside host. Keep the kiosk out without stopping the clerk or the supplier. | A control only acts on traffic that passes through it, so a threat that starts inside needs a boundary inside. |
| Recover safely | The Gateway rule, and a segment around Finance that lets only the supplier and the Finance clerk cross. | The link between the Core Switch and Finance has failed, and nothing can reach Finance. A segment already protects Finance, and the kiosk is still trying. Bring Finance back without letting the kiosk in. | A recovery route that goes around a control removes the protection that control gave you. |

One retry is allowed after a failed wave. The reference answers are the same as the matching rounds in part 2.
