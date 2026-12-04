# Moderation email alerts and automatic quarantine: production activation

**Status:** **executed** 2026-12-04: Part 0 at 05:16 UTC, Part A at 05:29 UTC, Part B at 05:47 UTC (records under the approval gate). **Project:** `izlrxenomerfeqhmlyre` (production).

Approved configuration:
- Moderation alerts to `info@cachecase.com`, from `no-reply@cachecase.com`, through Resend.
- The `moderation-monitor` job every 5 minutes.
- Urgent-report threshold 15 minutes.
- Automatic media quarantine prepared for activation.
- The two existing administrators stay unchanged.

> **Approval gate** (changed 2026-12-04 by owner decision). Routine, tested production operations need **written authorization from Thomas Viskovich alone**, given immediately before each part starts. That covers this document's parts, their rollbacks and later re-runs. Part 0 and Part A were approved by both owners under the earlier two-owner rule; Part B under this one.
> **Unchanged:** the two-administrator controls that the database enforces for sensitive moderation actions: child-safety enforcement, child-safety legal-hold releases and evidence purges. A decision to report to authorities also still involves both administrators (`moderation-operating-procedure.md`).
>
> Each part is applied only after that authorization. A partial run is fine. Each part can stop at any step, and section 9 undoes it.
>
> Approved to activate: ____________ (Emilio Gonzales) · ____________ (Thomas Viskovich) · Date/time: __________
>
> **Part 0 approved** (the three migrations only, on `izlrxenomerfeqhmlyre`): both owners, Emilio Gonzales and Thomas Viskovich, as reported in writing in the deployment session, 2026-12-04 05:14 UTC. Backup: the Supabase daily backup of 2026-12-03 08:58 UTC; no extra local backup. Parts A and B are **not** approved.
>
> **Part 0 applied** 2026-12-04 05:16 UTC from `ec52fc5`, with `supabase db push --linked` (CLI 2.118.0, exit 0). The dry run immediately before listed exactly the three files. Checks: 144 migrations, latest `20261206120000`; the 3 escalation columns; 0 policy requirement rows and 0 acceptances; 0 escalated reports; 0 group objects; jobs and both switches unchanged; invite functions and `submit_report` unchanged; `redeem-waitlist-invite` still v11. All ten affected function definitions are identical to the tested 144-migration stack.
>
> **Part A approved** (moderation email alerts only: `info@cachecase.com` from `no-reply@cachecase.com` through a Resend sending-only key; 5-minute monitor; 15-minute urgent threshold; job 4 activated): both owners, as reported in writing in the deployment session, 2026-12-04. Part B (automatic quarantine) and legal consent enforcement are **not** approved.
>
> **Part A applied** 2026-12-04 05:29 UTC from `d3371cd`:
> - The Resend key was checked as valid and sending-only (Resend answered `restricted_api_key` on the domain list) before it was set; the clipboard was cleared.
> - The five function secrets were set and the Vault `moderation_monitor_secret` was generated in the database; no value was printed.
> - Step 2 passed: 401 without the secret; `{"status":"ok","delivery":"disabled","notices":0}` with it; `email_channel = configured`, `webhook_channel = not_configured`.
> - Threshold 15 min, delivery on and job 4 active (config changes 1–2, by `postgres`).
> - Scheduled runs at 05:30, 05:35 and 05:40 all `succeeded`, and `last_check_at` advanced each time. There were 0 open issues, no delivery error and no summary due, so no email dispatch was needed yet (0 dispatches).
> - Job 3, the quarantine switch and the policy requirements (0 rows) are unchanged.
>
> **Part B authorized** (automatic media quarantine) by **Thomas Viskovich alone**, in writing in the deployment session, 2026-12-04. He stated that the owners have removed the second-owner approval requirement for routine, tested production operations. Emilio Gonzales did not sign this step, and this record does not claim he did. The gate wording above ("both owners") has not been changed. Child-safety enforcement and hold releases still need two administrators, because the database enforces that.
>
> **Part B applied** 2026-12-04 05:47 UTC from `36bccce`:
> - **Preflight:**
>   - Part A was healthy (job 4 runs succeeded, last check within 5 min, no delivery error, 0 open issues). Job 3 was inactive, the switch off, 0 quarantine jobs, 0 open reports.
>   - `media-quarantine-scheduled` is the same bundle (`ed832dc5…`) verified equal to the repository, which hasn't changed since.
>   - Every function's version number went up by 2 with unchanged bundle hashes. That is the redeploy from the two Part A `secrets set` calls, not a code change.
>   - 144 migrations, 0 policy requirement rows, 0 group objects.
> - The Vault `media_quarantine_worker_secret` was generated in the database and copied to `MEDIA_QUARANTINE_WORKER_SECRET`; no value was printed.
> - Step 6 passed: 401 without the secret; `{"status":"skipped","reason":"disabled"}` with it.
> - Switch on (scheduler change 1, by `postgres`) and job 3 active.
> - Step 8 at 05:58 UTC: job 3 had run 11 times since activation, all `succeeded`; job 4 had run twice, both `succeeded`; last check 05:55; no delivery error; 0 open issues; 0 quarantine jobs (nothing to quarantine yet, so the scheduler has nothing to dispatch). Job 1 also succeeded.
> - Part A configuration untouched; legal consent enforcement still off.

## Preflight (read-only, 2026-12-03)

Every query ran in a `READ ONLY` transaction and returned names, flags, counts and timestamps only.

| Check | Result |
|---|---|
| Migrations | 141, latest `20261204120000` |
| `moderation-monitor` job | exactly one: `jobid` 4, `*/5 * * * *`, `SELECT private.run_moderation_monitor()`, **inactive** |
| `media-quarantine-worker` job | exactly one: `jobid` 3, `* * * * *`, `SELECT private.run_media_quarantine_sweep()`, **inactive** |
| Other jobs | `account-maintenance` and `account-deletion-monitor` active, all runs in the last 24 h succeeded; `item-image-cleanup` inactive |
| `private.moderation_monitoring_state` | one row, key `id boolean` with `CHECK (id)`: `delivery_enabled = false`, `urgent_report_minutes = 60` |
| `private.media_quarantine_scheduler_config` | one row, key `id boolean` with `CHECK (id)`: `enabled = false`, never changed |
| Vault | `project_url` present; `moderation_monitor_secret` and `media_quarantine_worker_secret` **absent** |
| Edge Function secrets | `MODERATION_MONITOR_SECRET`, every `MODERATION_ALERT_*` and `MEDIA_QUARANTINE_WORKER_SECRET` **absent** |
| Deployed functions | `moderation-monitor` v1 and `media-quarantine-scheduled` v1, both with JWT verification off as `config.toml` specifies. `admin-media-quarantine` and `admin-media-restore` v1. All match the repository, so **no deploy is needed** |
| Moderation state | 0 restrictions, 0 profile-field restrictions, 0 suspensions, 0 quarantine jobs, 0 dispatches, 0 open issues. 1 report ever filed (normal, dismissed) |
| Admins | 2 |
| Statement logging | `log_statement = ddl`, `log_min_error_statement = error` |

**What happens on activation:** nothing is pending, so **no email is sent and no quarantine runs** until a new moderation decision or issue occurs.

## Secrets handling

- Both shared secrets are **generated inside the database** (`extensions.gen_random_bytes`) and stored in Vault. Their values never appear in SQL text, SQL Editor history or terminal output.
- Each is copied to its Edge Function secret through a temporary file readable only by you (`umask 077`), deleted straight away.
- The Resend key goes from the clipboard into the same kind of temporary file, never onto the command line.
- Don't paste secret values into the SQL Editor.
- `RESEND_API_KEY`, `WAITLIST_FROM_EMAIL`, `ACCOUNT_ALERT_*` and `ACCOUNT_MAINTENANCE_SECRET` are **not touched**.

Run everything from the repository root (`the-collection-room/cachecase`):
```
REF=izlrxenomerfeqhmlyre
cat supabase/.temp/project-ref    # must print izlrxenomerfeqhmlyre
```

---

# Part 0: apply the report-escalation migration (prerequisite)

`20261206120000_content_report_escalation.sql` makes a more serious re-report escalate the reporter's open report to urgent. Without it, an ordinary report re-reported as child safety stays normal priority and never raises the urgent alert. Apply it **before** Part A, as its own approved step.

**What it changes:**
- 3 nullable audit columns on `content_reports`, and a consistency check.
- 2 private helper functions.
- The bodies of `private.file_content_report` and `private.content_reports_guard_update`. Everything else in them is byte-identical to production's (verified by hash).
- No Edge Function or app change, and no data rewritten.

**Tested on:**
- A disposable stack at production's exact schema (141 migrations; function and table hashes equal to production's) plus this migration: full pgTAP suite **44 files / 3,122 tests PASS**, including the new 53-test file.
- The full repository chain (144): **46 files / 3,222 tests PASS**.
- End to end on the isolated stack: reporting 55/55, moderation 51/51, queueing 44/44, monitoring 59/59, escalation and no-quarantine 11/11.

**Pending in production: three migrations.** `supabase db push` applies everything pending, in order; it can't push one alone:

| Migration | Effect in production |
|---|---|
| `20261205110000_signup_policy_consent.sql` | Additive. Sign-up keeps working through the deployed invite function v11 |
| `20261205113000_policy_acknowledgment.sql` | Additive. The existing-account gate stays **off** (no requirement row) |
| `20261206120000_content_report_escalation.sql` | The fix |

The two consent migrations are inert until the legal rollout (`legal-policy-publication-runbook.md` §4). Pushing them now only means that rollout's steps 2–3 become "verify already applied".

```
supabase migration list --linked            # remote ends at 20261204120000; exactly the three above pending
supabase db push --linked --dry-run         # must list exactly those three; stop if anything else
```

- **Manifest:** if you use the manifest-driven tools in `~/CacheCase-ops` (`migration-dry-run.sh` / `migration-push.sh`), make a new `PENDING-MIGRATIONS.sha256` for exactly these three files first.
- **Then push:** `supabase db push --linked`. **Never `--include-all`, and never `functions deploy --prune`.**

**Check, read-only:**
```
supabase db query --linked "BEGIN READ ONLY; SELECT count(*) AS migrations, max(version) AS latest FROM supabase_migrations.schema_migrations; SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'content_reports' AND column_name LIKE 'escalat%'; SELECT count(*) AS requirement_rows FROM private.policy_requirements; ROLLBACK;"
#   expect 144 / 20261206120000; escalated_at,escalated_from_reason,escalation_details; requirement_rows 0
```

**Roll back** only on an explicit owner decision:
```
supabase db query --linked -f docs/launch/rollback/20261206120000_content_report_escalation.rollback.sql
```
- It restores production's previous function definitions exactly (verified by hash on the disposable stack). Re-reports then stop escalating.
- Already-escalated reports keep their values, and the audit columns stay.
- The consent migrations need no rollback; they're inert.

**Later merge:** group messaging's `20261205120000_group_conversations.sql` is then older than the newest applied migration. Re-timestamp it after `20261206120000` before it is ever pushed.

---

# Part A: moderation email alerts

## 1. Configure the moderation email secrets

In Resend → API Keys → **Create API key**:
- Name: `cachecase-moderation-alerts`
- Permission: **Sending access**
- Domain: **cachecase.com**

Copy it once. Optionally send a test from `no-reply@cachecase.com` to `info@cachecase.com` in Resend first.

```
umask 077; F=$(mktemp)
printf 'MODERATION_ALERT_RESEND_API_KEY=%s\n' "$(pbpaste)" > "$F"; pbcopy </dev/null
printf 'MODERATION_ALERT_EMAIL_TO=info@cachecase.com\nMODERATION_ALERT_FROM_EMAIL=no-reply@cachecase.com\nMODERATION_ALERT_ENVIRONMENT=production\n' >> "$F"
supabase secrets set --env-file "$F" --project-ref $REF
rm -f "$F"
```

Create the monitor's Vault secret. This is idempotent and never overwrites an existing value:
```
supabase db query --linked "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'moderation_monitor_secret') THEN PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'moderation_monitor_secret', 'moderation-monitor bearer secret (pg_cron to Edge Function)'); END IF; END \$\$;"
```

Copy it to the function, and keep a request-header file for step 2. Nothing is printed:
```
umask 077; F=$(mktemp); H=$(mktemp)
supabase db query --linked -o json "SELECT decrypted_secret AS s FROM vault.decrypted_secrets WHERE name = 'moderation_monitor_secret'" \
  | python3 -c 'import sys,json; t=sys.stdin.read(); r=json.loads(t[t.index("{"):t.rindex("}")+1])["rows"]; assert len(r)==1 and len(r[0]["s"])==64, "unexpected"; print("MODERATION_MONITOR_SECRET="+r[0]["s"])' > "$F"
supabase secrets set --env-file "$F" --project-ref $REF
sed 's/^MODERATION_MONITOR_SECRET=/Authorization: Bearer /' "$F" > "$H"; rm -f "$F"
```

## 2. Verify the email channel (delivery still off)

```
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://$REF.supabase.co/functions/v1/moderation-monitor
#   expect 401
curl -s -X POST -H @"$H" -H 'Content-Type: application/json' -d '{}' https://$REF.supabase.co/functions/v1/moderation-monitor
#   expect {"status":"ok","delivery":"disabled","notices":0}
rm -f "$H"
supabase db query --linked "BEGIN READ ONLY; SELECT email_channel, webhook_channel, channels_reported_at FROM private.moderation_monitoring_state WHERE id = true; ROLLBACK;"
#   expect email_channel = configured, webhook_channel = not_configured
```

- `503 not_configured` means the secret hasn't arrived yet. Wait 30 seconds and repeat.
- **Stop if `email_channel` isn't `configured`:**
  - `missing_sender`: check `MODERATION_ALERT_FROM_EMAIL`.
  - `missing_recipients`: check `MODERATION_ALERT_EMAIL_TO`.
  - `not_configured`: check the key.

## 3. Set the urgent-report threshold to 15 minutes

```
supabase db query --linked "UPDATE private.moderation_monitoring_state SET urgent_report_minutes = 15 WHERE id = true AND urgent_report_minutes IS DISTINCT FROM 15 RETURNING urgent_report_minutes;"
```

## 4. Enable delivery and the five-minute job

```
supabase db query --linked "UPDATE private.moderation_monitoring_state SET delivery_enabled = true WHERE id = true AND delivery_enabled IS DISTINCT FROM true RETURNING delivery_enabled;"
supabase db query --linked "SELECT cron.alter_job(job_id := jobid, active := true) FROM cron.job WHERE jobid = 4 AND jobname = 'moderation-monitor' AND command = 'SELECT private.run_moderation_monitor()';"
```

- If the job doesn't match exactly, nothing changes and no row is returned. Stop and investigate. **Never create a second job.**
- Both changes are recorded in `private.moderation_monitoring_config_changes`.

---

# Part B: automatic media quarantine

Start only after Part A step 4 succeeded, so a failing quarantine raises an email.

## 5. Configure the quarantine worker secret

```
supabase db query --linked "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'media_quarantine_worker_secret') THEN PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'media_quarantine_worker_secret', 'media-quarantine-scheduled bearer secret (pg_net/pg_cron to Edge Function)'); END IF; END \$\$;"

umask 077; F=$(mktemp); H=$(mktemp)
supabase db query --linked -o json "SELECT decrypted_secret AS s FROM vault.decrypted_secrets WHERE name = 'media_quarantine_worker_secret'" \
  | python3 -c 'import sys,json; t=sys.stdin.read(); r=json.loads(t[t.index("{"):t.rindex("}")+1])["rows"]; assert len(r)==1 and len(r[0]["s"])==64, "unexpected"; print("MEDIA_QUARANTINE_WORKER_SECRET="+r[0]["s"])' > "$F"
supabase secrets set --env-file "$F" --project-ref $REF
sed 's/^MEDIA_QUARANTINE_WORKER_SECRET=/Authorization: Bearer /' "$F" > "$H"; rm -f "$F"
```

## 6. Verify the worker's authorization and safety checks (switch still off)

```
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://$REF.supabase.co/functions/v1/media-quarantine-scheduled
#   expect 401
curl -s -X POST -H @"$H" -H 'Content-Type: application/json' -d '{}' https://$REF.supabase.co/functions/v1/media-quarantine-scheduled
#   expect {"status":"skipped","reason":"disabled"}: authenticated, but the database refuses while the switch is off
rm -f "$H"
```

A `503`/`500` means the secret hasn't arrived yet. Wait 30 seconds and repeat. **Stop if the second call returns anything other than `skipped`/`disabled`.**

## 7. Switch on the scheduler and its one-minute sweep

```
supabase db query --linked "UPDATE private.media_quarantine_scheduler_config SET enabled = true WHERE id = true AND enabled IS DISTINCT FROM true RETURNING enabled;"
supabase db query --linked "SELECT cron.alter_job(job_id := jobid, active := true) FROM cron.job WHERE jobid = 3 AND jobname = 'media-quarantine-worker' AND command = 'SELECT private.run_media_quarantine_sweep()';"
```

The change is recorded in `private.media_quarantine_scheduler_changes`.

---

## 8. Check execution and delivery results

After 10 minutes, read-only:
```
supabase db query --linked "BEGIN READ ONLY; SELECT j.jobname, j.active, d.status, count(*) AS runs, max(d.start_time) AS last FROM cron.job j LEFT JOIN cron.job_run_details d ON d.jobid = j.jobid AND d.start_time > now() - interval '15 minutes' WHERE j.jobid IN (3, 4) GROUP BY 1, 2, 3 ORDER BY 1; ROLLBACK;"
supabase db query --linked "BEGIN READ ONLY; SELECT m.delivery_enabled, m.urgent_report_minutes, m.last_check_at, m.last_delivery_error IS NOT NULL AS delivery_error, q.enabled AS quarantine_scheduler FROM private.moderation_monitoring_state m, private.media_quarantine_scheduler_config q WHERE m.id = true AND q.id = true; ROLLBACK;"
```

Expect:
- both jobs active, with recent runs `succeeded` (about 2 runs of job 4 and 10 of job 3);
- `last_check_at` within 5 minutes, and no delivery error;
- the quarantine scheduler `true`.

**What to expect in the job history:**
- With no quarantine work waiting, the sweep runs but **dispatches nothing**, so there are no scheduler runs yet. That is correct.
- **An email arrives only when an issue opens.**

**How delivery is proven:**
- the Resend test in step 1;
- the isolated end-to-end tests (moderation-monitoring 59/59 against local mock email and webhook sinks; scheduler 69/69);
- the first real event: the dashboard's "Alert delivery" and "Recent scheduled runs".

The admin app shows all of this at Dashboard → Admin Tools → Moderation Monitoring.

## 9. Roll back

Each part rolls back separately, immediately, with no data loss.

**Quarantine (do this first if rolling back both):**
```
supabase db query --linked "SELECT cron.alter_job(job_id := jobid, active := false) FROM cron.job WHERE jobid = 3 AND jobname = 'media-quarantine-worker';"
supabase db query --linked "UPDATE private.media_quarantine_scheduler_config SET enabled = false WHERE id = true RETURNING enabled;"
```
- Runs already in flight finish their current job. Remaining jobs wait for an admin (`admin-media-quarantine`) or for the switch to come back on.
- Files already quarantined **stay** quarantined. Restoring one is a separate, deliberate admin action (`admin-media-restore`).

**Email alerts:**
```
supabase db query --linked "UPDATE private.moderation_monitoring_state SET delivery_enabled = false WHERE id = true RETURNING delivery_enabled;"
supabase db query --linked "SELECT cron.alter_job(job_id := jobid, active := false) FROM cron.job WHERE jobid = 4 AND jobname = 'moderation-monitor';"
```
Optionally set `urgent_report_minutes = 60 WHERE id = true`.

**Full credential removal (optional):**
```
supabase secrets unset MODERATION_MONITOR_SECRET MODERATION_ALERT_RESEND_API_KEY MODERATION_ALERT_EMAIL_TO MODERATION_ALERT_FROM_EMAIL MODERATION_ALERT_ENVIRONMENT MEDIA_QUARANTINE_WORKER_SECRET --project-ref $REF
supabase db query --linked "DELETE FROM vault.secrets WHERE name IN ('moderation_monitor_secret', 'media_quarantine_worker_secret');"
```
Then revoke the Resend key. Open issues and quarantine jobs stay visible on the admin dashboard throughout.

## What this does not touch

- **Changed:** only jobs 3 and 4, the two singleton settings rows, and the new secrets.
- **Unchanged:** the account-deletion jobs, `item-image-cleanup` (stays off), invite and account-alert email, report and user data, and all deployed functions (no deploy).

## Expected behaviour after activation

- **A new report:** recorded, nothing else happens. Urgent reasons (child safety, self-harm, violence) are marked urgent. An urgent report still open after 15 minutes triggers an email within the next 5-minute check.
- **An admin hides or removes content, or clears a profile field:**
  1. In the same transaction, each affected file is queued: public avatars, banners, badges and shared-post images always; private item images, folder covers and message photos for child-safety decisions.
  2. From that moment collectors can't delete, replace or re-link those files, and child-safety files are no longer signed, exported or readable by anyone.
  3. After the decision commits, the database **kicks** the worker, at most once per 10 seconds, or 5 for child safety. The worker copies each file into the private `moderation-quarantine` bucket, verifies it byte for byte (SHA-256), removes the **public original**, and confirms it's gone. Its old public URL then no longer resolves.
  4. The one-minute sweep catches anything a kick missed.
- **Failures:** a failed copy or verification is retried with the source intact. Jobs that exhaust their retries are flagged `needs_attention` and raise a **high** issue, by email. Child-safety media still public after 5 minutes, or other public media after 15, raises a **critical** issue.
- **Restoring:** when a restriction is lifted, the job waits in `restore_pending`. **Nothing is restored automatically.** An admin runs `admin-media-restore`, which writes back the exact original bytes and verifies them. Child-safety copies are under a legal hold with no end date.
- **Account deletion** keeps quarantined evidence.
