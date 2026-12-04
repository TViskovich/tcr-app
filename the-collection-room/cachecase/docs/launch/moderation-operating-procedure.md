# Moderation operating procedure (initial beta)

**For:** the two CacheCase administrators (the owners) · **Status:** for owner approval, December 2026.

Both owners have production administrator accounts. Moderation is done in the app: Dashboard → Admin Tools → **Reports** and **Moderation Monitoring**. Live in production since 2026-12-04 (`moderation-alerts-activation.md`):
- alerts go to `info@cachecase.com`, checked every 5 minutes;
- urgent reports alert after 15 minutes;
- media of removed content is quarantined automatically, swept every minute.

**The monitor emails only when something is wrong.** With no open issue it sends nothing, not even a daily summary. Silence is normal; "last check" on Moderation Monitoring is what shows it is running.

This is not legal advice.

## Who

- **Primary (duty admin):** one owner each day, per the rota below. Does the daily checklist and answers alerts first.
- **Backup:** the other owner. Takes over if the primary hasn't acknowledged an urgent or critical alert within **1 hour**, or has said they're unavailable. Gives the second-admin confirmation when the system requires it.
- **Handover:** a one-line message between the owners when the duty changes or either is unreachable (travel, no signal). No content, ids or links in it.
- **Both owners read `info@cachecase.com`,** with notifications on their phones.
- **Two administrators are always needed for** (enforced by the database, whoever authorizes deployments):
  - child-safety enforcement;
  - releasing child-safety legal holds (request and approval by different admins);
  - evidence purges.
- **Both owners also decide together** any report to authorities.

| Days | Primary | Backup |
|---|---|---|
| Mon, Wed, Fri, Sun | __________ | __________ |
| Tue, Thu, Sat | __________ | __________ |

(Fill in the names; swap whenever agreed by the handover message.)

## Daily (primary, about 10 minutes)

- [ ] **Report queue.** Admin Tools → Reports. Review every open report, urgent first. Resolve each one (action or dismiss), or claim it if it needs more time. Aim for no ordinary report open longer than 24 hours. Read each report's description, not only its reason.
- [ ] **Moderation Monitoring.** Check that:
  - the monitor is **active** and delivery is **on**;
  - **last check** is within the last 10 minutes;
  - the quarantine scheduler is **on**, with no **stale** or failed scheduled runs;
  - there are no open critical or high issues;
  - Alert delivery shows no failures.
- [ ] **`info@cachecase.com`.** Read alerts and user messages.
- [ ] **Handover.** If tomorrow's primary changes or you'll be unreachable, send the one-line handover.

**Weekly (either owner):** `admin-snapshot-reconcile` dry run (`media-quarantine-operations-runbook.md` §6).

**Email-delivery check:** once before the beta, then after any change to Resend, the `cachecase.com` domain or the `info@` mailbox (procedure below).

## Urgent reports

Child-safety, self-harm and violence reports are marked **urgent** automatically. One still open after 15 minutes raises an email alert.

- **Handle the same day, and as fast as possible.** Start as soon as the alert is seen. Acknowledge the issue on Moderation Monitoring so the other owner knows someone is on it. Acknowledging never resolves it.
- **Immediate risk to someone's safety** (self-harm or violence): contact emergency services (911 in the US) with what you know, then restrict the content and account.
- **Escalated reports.** If someone reports the same thing again with a more serious urgent reason while their first report is open, the database escalates that report: new reason, **urgent**, original reason kept as "escalated from". (Migration `20261206120000`, live since 2026-12-04.) Still read every open report for what it describes, not only its reason.
- An escalated report's age counts from the original report, so it raises the urgent alert at the next check. Treat it as new: it may describe something worse than its first reason did.
- Re-report details are stored with the report but **not yet shown** on the admin report screen.

## Monitoring health

- **"Last check" older than 15 minutes, or the monitor inactive:** check the jobs (`moderation-alerts-activation.md` §8). Nothing alerts if the monitor itself stops, so this daily look is the safeguard. Until it's fixed, the duty admin checks the queue every few hours.
- **Failed email delivery:** shown under Alert delivery, and retried after 15 minutes, 30, 60, 120, 240, then every 6 hours.
  - Check Resend: whether the key was revoked, the domain is still verified, or sending is suspended.
  - Check that `info@cachecase.com` still receives mail.
  - Until fixed, check the dashboard at least twice a day.

## Email-delivery check (no report, no content)

Proves that a mail from `no-reply@cachecase.com` reaches `info@cachecase.com` through Resend. It sends one plain test message and touches nothing in the app or the database. The production alert key is stored only in Supabase and can't be read back, so the check uses a **temporary** key.

1. Resend → API Keys → Create: name `cachecase-delivery-check`, **Sending access**, domain **cachecase.com**. Copy it.
2. In a terminal (the key is never shown or stored):
   ```
   umask 077; H=$(mktemp)
   printf 'Authorization: Bearer %s\n' "$(pbpaste | tr -d '[:space:]')" > "$H"; pbcopy </dev/null
   curl -s https://api.resend.com/emails -H @"$H" -H 'Content-Type: application/json' \
     -d '{"from":"CacheCase <no-reply@cachecase.com>","to":["info@cachecase.com"],"subject":"[CacheCase] Alert delivery check","text":"Routine delivery check for CacheCase moderation alerts. No action needed."}'
   rm -f "$H"
   ```
   Expect `{"id":"…"}`.
3. **Both owners** confirm it arrived in the inbox (not spam) and that their phones notified them. Resend → Emails shows it as **Delivered**.
4. **Delete the temporary key** in Resend.

If it lands in spam, mark it "not spam" and add `no-reply@cachecase.com` to contacts on both phones. If it doesn't arrive, check the domain's DNS status in Resend before the beta.

## Manual quarantine recovery: rehearsal

Practises the manual worker call (`media-quarantine-operations-runbook.md` §2) in production **without touching any media**. The worker only acts on queued jobs, so with an empty queue it claims nothing and changes no file and no job. Takes 5 minutes; any admin.

1. Get a session token and the `rpc` helper: `child-safety-escalation-checklist.md` §5.
2. Read the queue (read-only):
   ```
   rpc admin_media_quarantine_overview '{}'
   rpc admin_media_quarantine_scheduler_status '{}'
   ```
   Go on **only if** `oldest_open_at` is `null` and `needs_attention` is `[]`. Otherwise stop: real work is waiting, and the scheduler, or the real recovery below, handles it.
3. Call the worker by hand, limited to one job:
   ```
   curl -s -X POST "$URL/functions/v1/admin-media-quarantine" -H "Authorization: Bearer $TOKEN" -H "apikey: $ANON" \
     -H 'Content-Type: application/json' -d '{"limit":1}'
   ```
   Expect `{"status":"ok","results":[]}`. A `401`/`403` means the token or admin rights are wrong: fix that now, not during an incident.
4. Run step 2 again: nothing changed. Then `unset TOKEN`.

If a job was queued in the seconds between steps 2 and 3, the call does exactly what the scheduler would have done with it: quarantine media of already-restricted content.

**In a real failure** (scheduler stalled or switched off, an issue open): the same call with `{"limit":10}`, repeated until the overview is empty, after reading `## Failed quarantine jobs` below.

## Failed quarantine jobs

Removing or hiding content queues its files, and the scheduler quarantines them within about a minute.

**Flagged or failed jobs** appear on Moderation Monitoring, under the issue or the quarantine queue, with an error code:
- `quarantine_attempts_exhausted` and `quarantine_needs_attention` raise a **high** alert.
- Child-safety media still public after 5 minutes, or other public media after 15, raises a **critical** alert.

**Then:**
1. Read the error code (`media-quarantine-operations-runbook.md` §3–4).
2. Retry only once the cause is understood.
3. **Never retry, cancel or purge after an `integrity_failure`.** Freeze, and investigate first.

**If the scheduler is stalled or switched off,** an admin can run the same worker by hand (runbook §2: a terminal call with an admin's signed-in session token). Practise this once before the beta.

## Child-safety escalation procedure

**The full owner checklist is `child-safety-escalation-checklist.md`:** roles, the exact legal-hold commands, quarantine failures and NCMEC. This section is the summary.

**When it applies:** any report with the reason child safety (always urgent), or anything an admin sees that may sexualise or endanger a minor.

### Never

- Download, save, copy, screenshot, forward, email, print or re-upload the content.
- Open it more than needed to decide.
- Put content, image links, ids or storage paths in chat, email or tickets.
- Show it to anyone except the second administrator, and only inside the admin tools.

### Steps (both administrators, the same day; start as soon as it is seen)

| # | Step | How | Status |
|---|---|---|---|
| 1 | Acknowledge | Moderation Monitoring → the issue → Acknowledge, so the other admin knows | Built |
| 2 | Assess, minimally | Admin Tools → Reports → the report. Images only through the report-media viewer, which asks for a child-safety confirmation | Built |
| 3 | Restrict the content | Report screen → Enforcement → hide or remove, reason child safety (needs a note, an explicit confirmation and **the second administrator**) | Built |
| 4 | Quarantine its files | Automatic within about a minute (on since 2026-12-04); if it stalls, the manual worker call (runbook §2). Confirm no child-safety quarantine issue stays open | Built, active |
| 5 | Restrict the account | Enforcement → suspend, reason child safety (second administrator required) | Built |
| 6 | Preserve | Don't dismiss, purge or delete anything. Child-safety reports, evidence and quarantine copies have no purge date and can't be purged (`moderation-retention-runbook.md`). A legal hold (for example for law enforcement) is placed with the admin database function `admin_place_legal_hold`; the app shows holds but has no button to place one | Built (holds: database function only) |
| 7 | Report to NCMEC | CyberTipline report (see below) | **Not established** |
| 8 | Immediate danger | If a child appears to be in immediate danger, contact law enforcement (911 in the US) at once | Owner responsibility |
| 9 | Record | Date and time, the report reference, the steps taken and by whom, and the CyberTipline report number. **Never the content** | Owner responsibility |

### NCMEC CyberTipline: what applies, and what is not yet in place

- **The duty.** US law (18 U.S.C. §2258A) requires providers of online services who obtain actual knowledge of apparent child sexual abuse material on their service to report it to NCMEC's CyberTipline as soon as reasonably possible, and to preserve the reported material and related information for a period set by law.
- **The owners decided not to obtain legal advice for the beta.** The details of how this duty applies to CacheCase have not been reviewed by an attorney.
- **CacheCase has no CyberTipline reporting process yet. Until the owners complete the actions below, it is not operational.** Steps 1–6 still happen. Then both owners decide together, the same day, how to report: at minimum, the CyberTipline's public reporting form, with law enforcement if anyone is in danger.
- **What a report needs** (the owners confirm on NCMEC's site):
  - what was found, and when;
  - the account involved;
  - where it appeared.

  Images are sent only through NCMEC's own system, never by email.

## Owner actions before the beta

- [ ] Fill in the rota (primary and backup per day).
- [ ] Run the email-delivery check; both owners confirm it arrived and notified their phones.
- [x] Carry out `moderation-alerts-activation.md`: done 2026-12-04 (Parts 0, A and B).
- [ ] Run the manual quarantine recovery rehearsal once.
- [ ] **NCMEC:**
  - decide who submits CyberTipline reports (named owner, plus a backup);
  - find out how CacheCase registers as an electronic service provider with NCMEC, and whether to do it before the beta;
  - confirm the current legal preservation period and that the built-in preservation (step 6) meets it;
  - write down the reporting steps here once established.
- [x] Apply migration `20261206120000` (report escalation): done 2026-12-04 (`moderation-alerts-activation.md`, Part 0).
