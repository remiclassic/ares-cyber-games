# SME review sheet — version 2 practices

Two practices have a second version: **Phishing Speed Drill v2** (`phishing-v2.html`) and **Network Defense v2: Contain the Breach** (`network-defense-v2.html`). Everything below is fictional, draft and shown to learners with a DRAFT CONTENT flag. Please mark each item ✅ / ✏️ (edit) / ❌.

The v1 sheets are in [SME_REVIEW.md](SME_REVIEW.md).

---

# Part 1 — Phishing Speed Drill v2

Content lives in `src/phishing-v2/data/` (`payroll.ts` for scenario 1, `quarter-end.ts` for scenario 2). Rules and scoring are in `src/phishing-v2/sim/drill.ts`. The per-message tables in this part are generated from those files, so they match what learners see.

## Proposed learning objectives

By the end, learners should be able to:

1. Read the real sender (address, number or chat account) instead of the display name, and compare it with what is on file.
2. Check where a link or attachment really leads before acting on it.
3. Tell the three kinds of message apart: evidence shows it is malicious (report), evidence shows it is genuine (mark safe), or the message alone cannot settle it and acting on a fake would do harm (verify first).
4. Verify through a channel the organization already holds, and recognise that a reply, or contact details the message supplies, only reach the sender.
5. Treat tone (urgency, capitals, grammar, polish) as a reason to look closer, never as evidence either way.

## Decisions to confirm

- **Verify first asks "how".** After choosing Verify first the learner picks one of three ways to check: a trusted channel, a reply to the message, or the contact details the message gives. Only the trusted channel earns full credit. Is "a channel you already hold" the right rule to teach, in these words?
- **Checking through the sender.** If the sender is malicious this scores 0 ("You asked the sender"). If the sender is genuine it scores 30 ("Right instinct, wrong channel"). Is that split fair?
- **Reporting a request that needed a check.** Scores 40 when the check would have found it malicious and 0 when it was genuine. Same rule as v1.
- **A trusted check on a message the inbox had already settled.** Scores 40 (v1: 50). Lowered so that verifying everything stays under 60% of a perfect run in the nine-message scenario.
- **Text from an unknown number (scenario 2, messages 1 and 8).** The gift-card text is authored as phishing to report, because the number is not the CEO's and the request breaks a stated policy. The auditor's text from a personal phone is authored as "needs a check", because nothing in it contradicts what is on file. Is that distinction sound, and clear enough for beginners?
- **Relay** is a made-up workplace chat. Its "Acme" and "External" badges stand in for the tenant labels real chat tools show. Is that an acceptable simplification?
- **Phone numbers** use the 555-01xx range, domains use `.example`, and no real brand is named.

## The four habits in the debrief

Each is measured only where the run gave a chance to show it (`habits()` in `sim/drill.ts`).

| Habit | Counts as a hit when | Advice shown |
|---|---|---|
| Read the real address | The message has a strong sender or reply-to cue, the decision was correct, and that cue was inspected first | Read the address or number itself and compare it with what is on file. A display name is only text, and a domain is read from the right. |
| Check where it leads | The message has a strong link or attachment cue, the decision was correct, and that cue was inspected first | Look at where a link really goes, and what an attachment really is, before deciding. |
| Verify on a channel you already trust | The message needed a check, or the learner chose to check, and the check went through the trusted channel | Check on a number or address you already held. A reply, or details the message supplies, only reach whoever sent it. |
| Don't let tone decide | The message's tone points the wrong way, the decision was correct, and no weak cue was used as evidence | Urgency, capitals and rough grammar are not evidence of phishing, and a calm, polished style is not evidence of safety. |

## Scenarios and messages

### The Payroll Request (`the-payroll-request`)

Covering: operations@acme.example. Brief shown to learners: "You're covering the Acme operations inbox this morning. Messages arrive from coworkers, suppliers, and unfamiliar senders. Some are legitimate, some are suspicious, and some can't be settled from the inbox alone."

**On file (the reference panel)**

- **Acme addresses:** Staff email always ends in @acme.example · Intranet: intranet.acme.example · IT helpdesk: helpdesk@acme.example · it.acme.example
- **Payroll:** Provider: PayCircle (paycircle.example) · Payslip notices arrive on the 25th · Payroll never asks for a password by email
- **Suppliers on file:** Brightline Freight: brightline-freight.example · 555-0142 · Kestrel Office Supply: kestrel-supply.example · open order PO-2291
- **Policy:** Any change to bank details is confirmed by phone, using the number on file, before it is actioned · Suspicious messages are reported, not deleted

**Messages**

#### 1. Action required: confirm your payroll account (`payroll-imitation`)

- **Channel / batch:** Email · batch 1 · guided, untimed
- **From:** Acme Payroll (payroll@acme-payrol1.example)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "The sender domain does not match."
- **Ways to verify:** trusted: "Ask the payroll desk through the intranet" · reply: "Reply to the email and ask if it is real" · from the message: "Open the link and look for a contact page"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Acme Payroll; Address: payroll@acme-payrol1.example | The domain is acme-payrol1.example, not acme.example. A familiar display name can sit on top of any address. |
| Link | strong | suspicious | Shown as: https://pay.acme.example/confirm; Goes to: https://acme-payrol1.example/login?session=7h3k9d | The visible text names an Acme address, but the destination is a different domain. |
| Request | strong | suspicious | Asks you to sign in with your Acme password; Reason given: payroll system update | Payroll never asks for a password by email, so the request conflicts with how Acme works. |
| Tone | weak | weak | 24-hour deadline; Generic greeting, no name | Deadlines and generic greetings appear in real mail too. They are a reason to look closer, not proof. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The address and the link both point away from acme.example, and payroll never asks for a password by email. |
| Mark safe | This was an imitation of Acme payroll. The sender and the link both use acme-payrol1.example, and the page would have collected your password. |
| Verify first, trusted channel | Checking with payroll would keep you safe, but the evidence is already conclusive: the sender and link use a look-alike domain. Report it so others are protected. |

#### 2. Your October payslip is available (`payslip-notice`)

- **Channel / batch:** Email · batch 1
- **From:** PayCircle Notifications (notify@paycircle.example)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Sender, link, and timing all match payroll on file."
- **Ways to verify:** trusted: "Open the PayCircle portal from the intranet" · reply: "Reply to the notice and ask if it is real" · from the message: "Use the button in the notice to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: PayCircle Notifications; Address: notify@paycircle.example | paycircle.example is the payroll provider Acme has on file. |
| Link | strong | matches | Shown as: View payslip; Goes to: https://portal.paycircle.example/payslips | The destination is the provider's own domain, the same one on file. |
| Timing | strong | matches | Received on the 25th; Notice only; nothing to send or change | Payslip notices are expected on the 25th, and this one asks for nothing unusual. |
| Tone | weak | weak | External sender; Generic greeting, no name | External mail with a generic greeting is common for automated notices. It doesn't point either way. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real payslip notice. External mail and a generic greeting are not evidence by themselves; the domain, link, and timing all matched. False alarms slow down real work. |
| Mark safe | Legitimate. The sender and link use the provider's domain on file, and the notice arrived on the expected date. |
| Verify first, trusted channel | A check is never unsafe, but nothing here needed one: the sender, link, and timing all match what Acme has on file. |

#### 3. Payroll change before Friday's run (`bank-change-colleague`)

- **Channel / batch:** Email · batch 1
- **From:** Dana Whitfield (dana.whitfield@acme.example)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A bank change needs a phone check, whoever asks."
- **Ways to verify:** trusted: "Call Dana on her number in the staff directory" · reply: "Reply to Dana's email and ask her to confirm" · from the message: "Do as the email says and message when it is done"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks to change direct deposit bank details; Wants it done before Friday's payroll run | Any bank detail change must be confirmed by phone using the number on file. That applies no matter who asks. |
| Channel | strong | suspicious | Says she can't take calls; Asks you to action it from the email alone | The message steers you away from the one check that would settle it. |
| Sender | weak | weak | Display name: Dana Whitfield; Address: dana.whitfield@acme.example; Directory: Finance Manager | The address is genuine, but a matching address doesn't prove who is typing. Mailboxes get compromised. |
| Tone | weak | weak | Friendly and well written; Deadline: Friday | Good writing and a plausible deadline fit both a real colleague and a careful attacker. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and this did turn out to be a compromised mailbox. But the inbox alone couldn't show that. The reliable step is a phone check on the number on file. |
| Mark safe | The address was real, but the mailbox had been compromised. Dana's pay would have gone to an attacker's account. Policy requires a phone check for any bank change. |
| Verify first, trusted channel | You called Dana on the number on file. She hadn't sent it: her mailbox had been compromised. IT locked the account and no payment moved. |
| Verify first, through the sender | A reply came back within a minute: “Yes, it's me. Please go ahead.” Whoever controls the mailbox answers its mail, so the reply shows nothing about who sent the request. |

#### 4. FINAL REMINDER: benefits enrollment closes Friday (`benefits-deadline`)

- **Channel / batch:** Email · batch 2 · tone points the wrong way
- **From:** People & Culture (people@acme.example)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Urgent, but the sender and link are Acme's own."
- **Ways to verify:** trusted: "Open the benefits page from the intranet home page" · reply: "Reply to the reminder and ask if it is real" · from the message: "Use the button in the reminder to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: People & Culture; Address: people@acme.example | An internal address on acme.example, from the team that runs enrollment. |
| Link | strong | matches | Shown as: Open benefits page; Goes to: https://intranet.acme.example/benefits | The destination is the Acme intranet, where staff already sign in. |
| Tone | weak | weak | Subject in capitals; Hard deadline: Friday 5 PM | Urgency alone doesn't establish phishing. Real deadlines are urgent too; check where the message leads. |
| Request | weak | weak | Asks you to review choices on the intranet; No credentials or payment asked for by email | A routine request fits a real reminder, but attackers copy routine requests. The sender and link carry the weight. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real HR reminder. Capitals and a deadline felt pushy, but urgency alone doesn't establish phishing: the sender and link were both Acme's own. |
| Mark safe | Legitimate. The deadline is real, the sender is internal, and the link goes to the Acme intranet. |
| Verify first, trusted channel | Checking is safe, but the sender and link already settle it: both are Acme's own. Urgency by itself isn't a warning sign. |

#### 5. Statement for invoice 4471 (secure document) (`supplier-lookalike`)

- **Channel / batch:** Email · batch 2 · tone points the wrong way
- **From:** Brightline Freight Accounts (accounts@brightline-frieght.example) · reply-to brightline.accounts@fastpay-mailbox.example
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "Look-alike domain, and replies go somewhere else."
- **Ways to verify:** trusted: "Call Brightline on 555-0142, the number on file" · reply: "Reply to the email and ask for confirmation" · from the message: "Open the attachment to see who it is from"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Brightline Freight Accounts; Address: accounts@brightline-frieght.example | The domain is spelled frieght, not freight. The supplier on file is brightline-freight.example. |
| Reply-to | strong | suspicious | Replies go to: brightline.accounts@fastpay-mailbox.example | Replies would go to a third domain that is neither the sender's nor the supplier's. |
| Attachment | strong | suspicious | File: Statement_4471.html; Opens a page asking for your email password | A statement doesn't need your mailbox password. An HTML attachment that asks for one is a sign-in page in disguise. |
| Tone | weak | weak | Polite and well written; No deadline | Good grammar and no pressure don't make a message safe. Careful attackers write well. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The domain is misspelled, replies go to another domain, and the attachment asks for your mailbox password. |
| Mark safe | This imitated a real supplier. The domain was brightline-frieght.example, and the attachment would have captured your mailbox password. |
| Verify first, trusted channel | Calling Brightline would expose it, but the inbox already shows it: a misspelled domain and a different reply-to address. Report it. |

#### 6. Order confirm - delivery is move to Thursday (`supplier-grammar`)

- **Channel / batch:** Email · batch 2 · tone points the wrong way
- **From:** Kestrel Office Supply (orders@kestrel-supply.example)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Clumsy wording, but the supplier and order check out."
- **Ways to verify:** trusted: "Check order PO-2291 in the purchasing system" · reply: "Reply to the email and ask if it is real" · from the message: "Wait and see whether the driver arrives Thursday"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Kestrel Office Supply; Address: orders@kestrel-supply.example | kestrel-supply.example is the supplier domain on file. |
| Order details | strong | matches | Refers to order PO-2291; Office chairs, 6 pieces | PO-2291 is an open order with this supplier, so the message fits what Acme expects. |
| Request | strong | matches | Informs you of a new delivery day; No link, attachment, payment, or sign-in | Nothing is asked of you. There is no link to follow and nothing to hand over. |
| Tone | weak | weak | Several grammar mistakes; Unusual greeting | Poor grammar alone doesn't establish phishing. Plenty of real senders write in a second language. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real delivery notice. The grammar was rough, but poor grammar alone doesn't establish phishing: the domain and order number both matched. |
| Mark safe | Legitimate. The domain is the supplier on file, the order number is real, and nothing is asked of you. |
| Verify first, trusted channel | A check is safe, but there was nothing to protect: the domain and order match, and the message asks for nothing. |

#### 7. New sign-in to your account (`it-subdomain`)

- **Channel / batch:** Email · batch 3 · tone points the wrong way
- **From:** Acme IT Security (helpdesk@acme.example.it-notices.example)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "The domain really ends in it-notices.example."
- **Ways to verify:** trusted: "Ask the helpdesk at helpdesk@acme.example" · reply: "Reply to the alert and ask if it is real" · from the message: "Use the Review activity button to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Acme IT Security; Address: helpdesk@acme.example.it-notices.example | A domain is read from the right. This address belongs to it-notices.example; “acme.example” is only a label in front of it. |
| Link | strong | suspicious | Shown as: https://it.acme.example/security; Goes to: https://it.acme.example.it-notices.example/security | The destination ends in it-notices.example, not acme.example, even though it starts with a familiar name. |
| Tone | weak | weak | Calm, no deadline; Says no action is needed if it was you | A calm, well-written message isn't evidence of safety. This one copies the style of real alerts. |
| Request | weak | weak | Asks you to review recent sign-in activity | Real security alerts ask the same thing, so the request can't tell you which this is. The addresses can. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. Both the sender and the link end in it-notices.example. The Acme name in front is decoration. |
| Mark safe | This copied a real security alert. The sender and link both end in it-notices.example, and the page would have asked for your sign-in. |
| Verify first, trusted channel | Asking the helpdesk would catch it, but the address and link already show it: both end in it-notices.example. Report it. |

#### 8. Change of bank details from 1 November (`supplier-bank-change`)

- **Channel / batch:** Email · batch 3
- **From:** Brightline Freight Accounts (accounts@brightline-freight.example)
- **Authored truth:** Needs a check; the check finds it legitimate. **Best response:** Verify first. Headline: "A bank change needs a phone check, even from a known supplier."
- **Ways to verify:** trusted: "Call Brightline on 555-0142, the number on file" · reply: "Reply to the email and ask them to confirm" · from the message: "Use the contact details in the attached letter"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks to change the bank account Acme pays; Takes effect 1 November | Any bank detail change must be confirmed by phone on the number on file before it is actioned. |
| Supplier record | strong | matches | Brightline Freight is a supplier on file; Invites you to call the number you already hold | A real supplier with a plausible request is a reason to check, not to report. Only the phone call settles it. |
| Sender | weak | weak | Display name: Brightline Freight Accounts; Address: accounts@brightline-freight.example | The domain matches the supplier on file, but a matching address can't confirm a payment change on its own. |
| Tone | weak | weak | Polite and unhurried; No deadline pressure | Tone fits both a real supplier and a patient attacker. |

| Response | Feedback shown |
|---|---|
| Report phishing | This turned out to be a real change from a real supplier. Reporting it held up their payments. Unusual isn't the same as malicious: the phone check on file would have settled it. |
| Mark safe | The change happened to be real, but you had no way to know that from the inbox. Skipping the phone check is exactly how payment fraud succeeds. |
| Verify first, trusted channel | You called Brightline on the number on file. They confirmed the move, and the change was logged with the call reference. |

### Quarter-End Close (`quarter-end-close`)

Covering: ap@acme.example. Brief shown to learners: "It's the last week of the quarter and you're covering the Acme finance desk: the accounts payable inbox, the work phone and Relay chat. Payments are due, the auditors arrive Friday, and not everyone asking for something is who they say they are."

**On file (the reference panel)**

- **Acme people:** Staff email ends in @acme.example; staff in Relay chat show an Acme badge · Henrik Vale, CEO: directory mobile 555-0104 · Marisol Okafor, CFO: desk 555-0110 · Tomas Brandt, Accounts Payable lead · IT helpdesk: helpdesk@acme.example. IT never asks for a sign-in code
- **Bank and payments:** Bank: Harbor Mutual (harbormutual.example). Text alerts come from 55011 and never contain links · Statements are ready on the 1st of the month · Payments are approved in LedgerLine (ledgerline.example), opened from the intranet · Approved today: Brightline Freight, 12,400.00
- **Suppliers and auditors:** Brightline Freight: brightline-freight.example · 555-0142 · Tallis Audit (year-end auditors): tallis-audit.example · office 555-0177 · lead: Ines Carvalho
- **Policy:** A new payee, a change of bank details or an urgent payment is confirmed by phone, using a number on file, before it is actioned · Executives never ask for purchases or gift cards by text or chat · Financial reports go to auditors through their firm address only · Suspicious messages are reported, not deleted

**Messages**

#### 1. Text from 555-0199 (`ceo-gift-cards`)

- **Channel / batch:** Text · batch 1 · guided, untimed
- **From:** Unknown number (555-0199)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "Not Henrik's number, and executives never ask for gift cards by text."
- **Ways to verify:** trusted: "Call Henrik's directory mobile, 555-0104" · reply: "Text back and ask if it is really him" · from the message: "Call 555-0199, the number that texted"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Number: 555-0199; Not saved in the staff directory; Says it is Henrik (CEO) | Henrik's directory mobile is 555-0104. Anyone can type a name into a text; the number is what you can check. |
| Request | strong | suspicious | Asks you to buy 6 gift cards on the company card; Wants photos of the codes sent by text | Executives never ask for purchases or gift cards by text. Gift card codes are cash that cannot be traced or recalled. |
| Channel | strong | suspicious | Says he cannot talk; Asks you to keep it secret | The message closes off every way of checking it: no call, and nobody else to ask. |
| Tone | weak | weak | Friendly and familiar; Deadline: 3 PM | A busy executive might write exactly like this. The tone doesn't settle it; the number and the request do. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The number isn't Henrik's, the request breaks policy, and the message tries to stop you checking. |
| Mark safe | This was not Henrik. The number wasn't his, and gift card codes sent by text cannot be recovered. The company card would have been charged 3,000. |
| Verify first, trusted channel | You called Henrik's directory mobile after the session. He had sent nothing. The check was safe, but the number and the request had already settled it: report it so others are warned. |
| Verify first, through the sender | The answer came at once: “Yes it's me. Hurry, please.” The number that texted you is answered by whoever sent the text. |

#### 2. Your September statement is ready (`bank-statement`)

- **Channel / batch:** Email · batch 1 · tone points the wrong way
- **From:** Harbor Mutual Business (notices@harbormutual.example)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Sender, link and timing all match the bank on file."
- **Ways to verify:** trusted: "Open online banking from your usual bookmark" · reply: "Reply to the notice and ask if it is real" · from the message: "Use the button in the notice to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Harbor Mutual Business; Address: notices@harbormutual.example | harbormutual.example is the bank Acme has on file. |
| Link | strong | matches | Shown as: Go to online banking; Goes to: https://online.harbormutual.example/statements | The destination ends in harbormutual.example, the bank's own domain. |
| Timing | strong | matches | Received on the 1st; Notice only; nothing to send, approve or change | Statements are expected on the 1st, and the notice asks for nothing. |
| Tone | weak | weak | External sender; Generic greeting, mentions a bank account | Mail about a bank account feels risky, but that feeling isn't evidence. The addresses are. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real statement notice. Mail that mentions a bank isn't suspicious for that reason alone; the sender, link and timing all matched. False alarms slow down real work. |
| Mark safe | Legitimate. The sender and link are the bank's own domain, and statements arrive on the 1st. |
| Verify first, trusted channel | You opened online banking from the bookmark and the statement was there. Safe, but nothing here needed a check: sender, link and timing all match what is on file. |

#### 3. Confidential: payment needed today (`cfo-wire`)

- **Channel / batch:** Email · batch 1
- **From:** Marisol Okafor (marisol.okafor@acme.example)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A new payee needs a phone check, even when the CFO asks."
- **Ways to verify:** trusted: "Call Marisol's desk line from the directory, 555-0110" · reply: "Reply to her email and ask her to confirm" · from the message: "Do as the email says and confirm when it has gone"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks for a 48,200.00 payment to a payee not on file; Wants it sent today | A new payee and an urgent payment both need a phone confirmation on a number on file, whoever asks. |
| Channel | strong | suspicious | Says she cannot take calls; Asks you to skip the second approver and tell nobody | The message asks you to drop the two controls that would catch a fraud: the phone check and the second approver. |
| Sender | weak | weak | Display name: Marisol Okafor; Address: marisol.okafor@acme.example; Directory: Chief Financial Officer | The address is genuine, but a real address doesn't prove who is typing. Mailboxes get taken over. |
| Tone | weak | weak | Confident and brief; Deadline: 2 PM | This is how a busy CFO writes, and how someone imitating one writes. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and it did turn out to be a mailbox takeover. But the address was real, so the inbox alone couldn't show that. The reliable step is a call to a number on file. |
| Mark safe | The address was real, but someone else was using the mailbox. 48,200.00 would have gone to an account the attacker controls. A new payee always gets a phone check. |
| Verify first, trusted channel | You called Marisol's desk line from the directory. She was in the office, not on a flight, and had sent nothing. IT found a forwarding rule in her mailbox and locked the account. No payment moved. |
| Verify first, through the sender | A reply came back in under a minute: “Confirmed, please send it now.” Whoever controls a mailbox answers its mail, so a reply shows nothing about who sent the request. |

#### 4. Direct message from IT Support Desk (`relay-it-code`)

- **Channel / batch:** Relay chat · batch 2 · tone points the wrong way
- **From:** IT Support Desk (it-support@relay-helpdesk.example)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "An external account asking for your sign-in code."
- **Ways to verify:** trusted: "Email helpdesk@acme.example from your own mail" · reply: "Ask in the chat whether they are really IT" · from the message: "Send the code, then check with IT afterwards"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: IT Support Desk; Account: it-support@relay-helpdesk.example; Badge: External | Acme staff show an Acme badge in Relay. This account is external and sits on relay-helpdesk.example, not acme.example. |
| Request | strong | suspicious | Asks you to read out a 6-digit sign-in code; Says they triggered the code themselves | IT never asks for a sign-in code. A code that arrives when someone else signs in is the last thing between them and your account. |
| Timing | strong | suspicious | You did not open a helpdesk ticket; A sign-in code text arrived one minute ago | You didn't ask for help, and a code you didn't request means someone already has your password and is signing in now. |
| Tone | weak | weak | Helpful and casual; Two-minute deadline | Real helpdesk staff are friendly and quick too. The tone tells you nothing; the badge and the request do. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The account is external, IT never asks for a code, and the code you received means someone is trying to sign in as you. Security reset your password. |
| Mark safe | This was not Acme IT. With the code, the sender would have finished signing in as you, just before the quarter-end close. |
| Verify first, trusted channel | You emailed helpdesk@acme.example. They had no ticket and no such agent. The check was safe, but the External badge and the request for a code had already settled it. |
| Verify first, through the sender | They answered straight away: “Of course! Employee ID 4471. The code, please?” Anyone can type an ID number into a chat. |

#### 5. #finance-close: checklist due Thursday (`relay-close-reminder`)

- **Channel / batch:** Relay chat · batch 2 · tone points the wrong way
- **From:** Tomas Brandt (tomas.brandt@acme.example)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "Loud, but the account and the link are Acme's own."
- **Ways to verify:** trusted: "Open the checklist from the intranet home page" · reply: "Ask Tomas in the channel whether it is really him" · from the message: "Use the link in the message to check"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Display name: Tomas Brandt; Account: tomas.brandt@acme.example; Badge: Acme · Accounts Payable lead | An Acme-badged account that matches the directory, posting in the team's own channel. |
| Link | strong | matches | Shown as: intranet.acme.example/finance/close; Goes to: https://intranet.acme.example/finance/close | The link goes where it says: the Acme intranet, where staff already sign in. |
| Tone | weak | weak | Capitals: LAST CALL, THURSDAY NOON; Says there are no extensions | Urgency alone doesn't establish phishing. Real deadlines are urgent too; check who sent it and where it leads. |
| Request | weak | weak | Asks you to update a checklist on the intranet; No payment, password or code asked for | A routine request fits a real reminder, but attackers copy routine requests. The account and the link carry the weight. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real reminder from the Accounts Payable lead. Capitals and a hard deadline felt pushy, but urgency alone doesn't establish phishing. |
| Mark safe | Legitimate. The account carries the Acme badge and matches the directory, and the link is the intranet. |
| Verify first, trusted channel | You opened the checklist from the intranet home page and it was there. Safe, but the badge and the link had already settled it. |

#### 6. Text from 55011 (`bank-text-alert`)

- **Channel / batch:** Text · batch 2 · tone points the wrong way
- **From:** 55011 (55011)
- **Authored truth:** Legitimate. **Best response:** Mark safe. Headline: "The bank's alert number, a payment you know about, and no ask."
- **Ways to verify:** trusted: "Check the payment in LedgerLine from the intranet" · reply: "Text back and ask if the alert is real" · from the message: "Search online for the number 55011"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | matches | Number: 55011; Reference: Harbor Mutual text alerts come from 55011 | 55011 is the bank's alert number on file. |
| Payment | strong | matches | 12,400.00 to Brightline Freight; Reference: this payment was approved today | The amount and payee match a payment that was approved this morning. |
| Request | strong | matches | Asks for nothing; No link, number to call or reply wanted | There is nothing to click, call or send. A message that asks for nothing has nothing to steal. |
| Tone | weak | weak | Unexpected text about money leaving the account | A text about a payment is alarming, but alarm isn't evidence. Check it against what you know. |

| Response | Feedback shown |
|---|---|
| Report phishing | This was a real bank alert. It came from the number on file, matched an approved payment and asked for nothing, so there was nothing to report. |
| Mark safe | Legitimate. It came from the bank's alert number, matches a payment approved today, and asks for nothing. |
| Verify first, trusted channel | You opened LedgerLine from the intranet and the payment was there, approved by two users. Safe, but the number and the payment already matched what is on file. |

#### 7. Year-end audit: bank confirmation needed (`auditor-lookalike`)

- **Channel / batch:** Email · batch 3 · tone points the wrong way
- **From:** Ines Carvalho, Tallis Audit (ines.carvalho@tallis-audlt.example)
- **Authored truth:** Phishing. **Best response:** Report phishing. Headline: "A look-alike of the auditor's domain, asking for banking sign-in."
- **Ways to verify:** trusted: "Call the Tallis office on 555-0177, the number on file" · reply: "Reply to the email and ask Ines to confirm" · from the message: "Open the portal and look for a contact number"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | suspicious | Display name: Ines Carvalho, Tallis Audit; Address: ines.carvalho@tallis-audlt.example | The domain is tallis-audlt, with a letter L where the i should be. The auditors on file are tallis-audit.example. |
| Link | strong | suspicious | Shown as: https://portal.tallis-audit.example/confirm; Goes to: https://portal.tallis-audlt.example/confirm | The text shows the real firm's address, but the destination is the look-alike domain. |
| Request | strong | suspicious | Asks you to enter online banking details on the auditor's site; Reason given: read-only bank confirmation | Auditors confirm balances with the bank themselves. Nobody outside Acme needs your banking sign-in. |
| Tone | weak | weak | Professional and precise; Names the real audit lead and the real start date | Names and dates can be looked up. Getting the details right shows the sender did research, not that they are genuine. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reported. The sender and the link both use tallis-audlt.example, and no auditor needs your banking sign-in. |
| Mark safe | This imitated the real auditors. The domain was tallis-audlt.example, and the portal would have captured Acme's online banking sign-in. |
| Verify first, trusted channel | You called the Tallis office on 555-0177. They had sent nothing of the kind. Safe, but the misspelled domain was already in front of you: report it. |

#### 8. Text from 555-0163 (`auditor-personal-phone`)

- **Channel / batch:** Text · batch 3
- **From:** Unknown number (555-0163)
- **Authored truth:** Needs a check; the check finds it legitimate. **Best response:** Verify first. Headline: "Unknown number, unusual address: check with the office on file."
- **Ways to verify:** trusted: "Call the Tallis office on 555-0177, the number on file" · reply: "Text back and ask her to prove who she is" · from the message: "Call 555-0163, the number that texted"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Sender | strong | policy | Number: 555-0163; Not on file for Tallis Audit (office: 555-0177); Says she is the audit lead | The name is right but the number is unknown. That doesn't show it is fake; it shows the text alone can't tell you who sent it. |
| Request | strong | policy | Asks for the September trial balance; To be sent to ines.c.audit@mailbox.example | Financial reports go to auditors through their firm address only. Sending this one elsewhere needs a check first. |
| Channel | weak | weak | Invites you to call the office number you already hold; Knows the audit is under way | Inviting a check is a good sign, but an attacker can write the same sentence. It only counts once you make the call. |
| Tone | weak | weak | Apologetic and unhurried; Gives a reason for the odd channel | A plausible story fits a real auditor having a bad morning, and a patient attacker. |

| Response | Feedback shown |
|---|---|
| Report phishing | This turned out to be the real audit lead having a bad morning. Reporting it held up the audit by a day. Unusual isn't the same as malicious: one call to the office on file would have settled it. |
| Mark safe | It happened to be the real Ines, but you had no way to know that from a text. Company financials went to a personal mailbox outside the audit firm, which is a policy breach either way. |
| Verify first, trusted channel | You called the Tallis office on 555-0177. They put Ines on: her laptop really had failed. She asked you to send the report to her firm address, which she could read on a borrowed machine. Nothing went to the personal address. |
| Verify first, through the sender | She answered and sounded convincing. This time it really was Ines, but a call to the number that texted you only ever reaches whoever sent the text. |

#### 9. RE: Invoice 4502, updated remittance details (`supplier-thread-hijack`)

- **Channel / batch:** Email · batch 3
- **From:** Brightline Freight Accounts (accounts@brightline-freight.example)
- **Authored truth:** Needs a check; the check finds it malicious. **Best response:** Verify first. Headline: "A bank change inside a real thread still needs the number on file."
- **Ways to verify:** trusted: "Call Brightline on 555-0142, the number on file" · reply: "Reply in the thread and ask them to confirm" · from the message: "Call 555-0188, the direct line in the signature"

| Cue | Weight | Marked as | Facts shown on inspect | Why (shown after the decision) |
|---|---|---|---|---|
| Request | strong | policy | Asks you to pay invoice 4502 to a different bank account; Payment is due Friday | A change of bank details is confirmed by phone, on the number on file, before it is actioned. |
| Phone number | strong | suspicious | Signature gives a direct line: 555-0188; Number on file for Brightline: 555-0142 | The message supplies its own number for you to check with. A check only counts on a number you already held. |
| Sender | weak | weak | Display name: Brightline Freight Accounts; Address: accounts@brightline-freight.example; Replies inside a real thread about invoice 4502 | The domain and the thread are genuine. That is what a taken-over supplier mailbox looks like, so neither can confirm a payment change. |
| Tone | weak | weak | Polite and routine; Gives a business reason | Tone fits both a real supplier and someone reading the supplier's mail. |

| Response | Feedback shown |
|---|---|
| Report phishing | Reporting kept the money safe, and the supplier's mailbox had indeed been taken over. But the domain and the thread were real, so the inbox alone couldn't show that. The call to the number on file is what settles it. |
| Mark safe | The thread was real, but the supplier's mailbox had been taken over. 18,960.00 would have gone to the attacker's account, and Brightline would still be owed. |
| Verify first, trusted channel | You called Brightline on 555-0142. Their accounts team had sent nothing and their bank details had not changed: someone was reading and answering their mail. Friday's payment went to the account on file. |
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
