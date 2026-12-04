# Child-safety escalation checklist (owners)

**For:** Emilio Gonzales and Thomas Viskovich, CacheCase's two administrators · **Status:** prepared December 2026, for owner approval.

This is not legal advice, and the owners decided not to obtain legal review for the beta. **CacheCase's NCMEC CyberTipline reporting is NOT yet operational.** It becomes operational only when the owner actions in section 6 are complete and recorded there.

Everywhere below, **"CSAM"** means apparent child sexual abuse material. It covers any content that sexualises a minor, whatever the reporter chose as the reason.

---

## 1. Roles

| Role | Who | Responsibilities |
|---|---|---|
| **Primary** (duty admin that day) | __________ | Acknowledges the alert, assesses, restricts (steps 1–5), opens the incident record |
| **Backup** (the other owner) | __________ | Gives the second-administrator confirmation the system requires for child-safety enforcement; takes over if the primary is unreachable for 1 hour |
| **CyberTipline submitter** | __________ (backup: __________) | Files the CyberTipline report (step 7), once section 6 is done |

- **Both owners** receive `info@cachecase.com` alerts on their phones.
- **Child-safety actions need both people:** the database refuses child-safety enforcement and child-safety hold releases from a single admin.
- **Neither owner reviews, or holds a hold over, evidence about their own account.**

## 2. The rules that never change

- [ ] **Don't** download, save, copy, screenshot, screen-record, forward, email, print or re-upload the content. Don't show it to anyone outside the two administrators. Don't keep it on a personal device.
- [ ] View it **only** in the admin tools: Admin Tools → Reports → the report. Images only through the report-media viewer, which requires a child-safety confirmation. Look **only as long as needed** to decide.
- [ ] **Never put** content, image links, storage paths or ids in chat, email, tickets or notes. Refer to "the report filed at <time>" or the issue code.
- [ ] **Never delete, dismiss or purge** anything connected to the case.

## 3. Steps when a child-safety report or CSAM is found

Same day. Start as soon as it is seen.

| # | Step | How | Built? |
|---|---|---|---|
| 1 | **Acknowledge** | Moderation Monitoring → the issue → Acknowledge (tells the other owner it's being handled) | Yes |
| 2 | **Assess minimally** | Report screen and report-media viewer only (section 2) | Yes |
| 3 | **Immediate danger?** | If a child appears to be at immediate risk, call **911** (or local police) first, with what you know, not the images | — owner action |
| 4 | **Restrict the content** | Report screen → Enforcement → hide or remove, reason **child safety**, with a note, an explicit confirmation and the **backup's** confirmation. Its files are locked at once: no longer signed, exported or readable | Yes |
| 5 | **Suspend the account** | **First** note the account id (section 5, "Find the ids"): it can only be looked up by username while the account is visible. Then Enforcement → suspend, reason child safety (backup confirms) | Yes |
| 6 | **Quarantine and preserve** | Files move into private quarantine automatically (active since 2026-12-04) under a child-safety hold with no end date. Confirm on Moderation Monitoring that no `child_safety_unquarantined` issue is open. Place an explicit child-safety legal hold on the report and the account (section 5). If quarantine fails, see section 4 | Yes (holds: through the API) |
| 7 | **Report to the CyberTipline** | Section 6. **Not operational yet** | No |
| 8 | **Record** | Incident record (below), never the content | — owner action |

**Incident record** (one per case; kept by the owners, not in the app):
- date and time found, and by whom;
- the report's filing time and the report and account ids (from section 5's lookup);
- the steps taken, with times and who did them;
- the CyberTipline report number and when it was filed;
- any law-enforcement contact.

## 4. When automatic quarantine fails

A child-safety file that is still public 5 minutes after the decision raises a **critical** `child_safety_unquarantined` email, reminded **hourly**. A flagged job raises a **high** issue.

1. **Don't** retry, cancel or purge anything until the error is read. After an `integrity_failure`, **freeze**: escalate, change nothing.
2. Moderation Monitoring → the issue: read its count, age and error code.
3. If the scheduler is stalled or off, run the worker by hand: `media-quarantine-operations-runbook.md` §2, with an admin session token (section 5 shows how to get one).
4. While the file is still public, it is **already** locked: collectors can't change or re-link it. But its public link still works until it's quarantined, so treat this as the most urgent task.
5. If it can't be fixed within the hour, record it, keep trying, and **don't** try to remove the file by any other means. That would destroy the evidence chain.

## 5. Legal holds: creating, reviewing and releasing

Holds stop purging; they don't block restriction, suspension or account deletion. Child-safety evidence is already blocked from purging, and a hold makes the preservation explicit.

**There are no hold controls in the app.** Holds are admin API functions, called with an admin's session.

**Get a session token** (terminal; the password isn't echoed or stored):
```
URL=https://izlrxenomerfeqhmlyre.supabase.co
ANON='<the project's public anon/publishable key: Supabase dashboard → Project Settings → API>'
read -r "EMAIL?Admin email: "; read -rs "PW?Password: "; echo
TOKEN=$(EMAIL="$EMAIL" PW="$PW" python3 -c 'import os,json;print(json.dumps({"email":os.environ["EMAIL"],"password":os.environ["PW"]}))' \
  | curl -s "$URL/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' --data-binary @- \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["access_token"])'); unset PW
rpc() { curl -s "$URL/rest/v1/rpc/$1" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "$2"; }
```

**Find the ids** (prints ids, times and usernames only, no content). Do this **before** suspending the account (step 5):
```
# The report id: the open child-safety reports, newest first.
rpc admin_report_queue '{"p_view":"open","p_target_type":null,"p_reason":"child_safety","p_priority":null,"p_age":null,"p_sort":null,"p_limit":20,"p_cursor":null}' \
  | python3 -c 'import sys,json;[print(r["id"], r["created_at"], r["target_type"]) for r in json.load(sys.stdin)["items"]]'
RID='<report id>'
# The reported account's username (the case never shows its id), then its id.
U=$(rpc admin_report_case "{\"p_report_id\":\"$RID\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["owner"]["username"])')
curl -s "$URL/rest/v1/profiles?username=eq.$U&select=id" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"
```

**Place a child-safety hold** (no end date; any admin):
```
rpc admin_place_legal_hold '{"p_subject_kind":"report","p_subject_id":"<report id>","p_basis_code":"child_safety_preservation","p_basis_note":"CyberTipline preservation","p_expires_at":null,"p_child_safety":true}'
```
Repeat with `"p_subject_kind":"account"` and the reported account's id. The response is the new hold (`"state":"active"`, `"hold_type":"child_safety"`).

**Review holds:**
```
rpc admin_list_legal_holds '{"p_state":"active","p_limit":50,"p_offset":0}'
```
The admin report screen's Legal holds card also lists them.

**Release a hold:**
- **Ordinary holds:** `admin_release_legal_hold`, by an admin **other than the one who placed it**.
- **Child-safety holds** take two steps, by two different admins:
  1. `admin_request_legal_hold_release`, which needs a legal-review reference;
  2. `admin_approve_legal_hold_release` with `"p_confirm_child_safety": true`, by an admin who is neither the requester nor the placer.

  With two administrators: the one who placed it requests, and the other approves. Neither may act on a hold over evidence about their own account.

  Don't release one before the legal preservation period (1 year after the CyberTipline report) ends. Releasing it still doesn't make the evidence purgeable.

Finally, `unset TOKEN`.

## 6. NCMEC CyberTipline: obligations and setup

**The obligations** (18 U.S.C. §2258A, as amended by the REPORT Act, Public Law 118-59, 2024):
- **Who:** providers of an electronic communication service or remote computing service to the public. A messaging and photo-sharing app like CacheCase likely qualifies.
- **What:** must report to NCMEC's CyberTipline, once they obtain actual knowledge of facts or circumstances of an apparent violation involving CSAM. Since 2024 the duty also covers apparent child sex trafficking and enticement.
- **Deadline:** **as soon as reasonably possible.** The statute sets no fixed number of hours. Treat it as **the same day**.
- **Preservation:** keep the reported content **for 1 year** after submitting the report (90 days before the REPORT Act). It must be stored securely, with access limited to those who need it, and the Act prescribes the preservation method. CacheCase's quarantine, child-safety holds and purge blocks already preserve it **indefinitely**, which covers the year.
- **Failing to report:** knowingly failing to report is subject to fines.

**How to report and contact NCMEC:**
- **Public form:** CyberTipline at report.cybertip.org, or phone 1-800-843-5678.
- **Provider registration:** providers register with NCMEC to report as a provider and to give NCMEC a contact point. The statute requires providers to supply their contact details. NCMEC's provider team: espteam@ncmec.org.

**Confirm the current steps with NCMEC before relying on them.** The registration details I found come from older NCMEC material.

**Owner actions** (reporting is not operational until all are ticked):
- [ ] Decide the CyberTipline submitter and backup (section 1).
- [ ] Contact NCMEC (espteam@ncmec.org) to register CacheCase as a provider, and record the outcome and account details **outside** the repository.
- [ ] Confirm how a provider report is filed (the provider portal versus the public form), and what it must include. Write the exact steps here.
- [ ] Confirm that the built-in preservation (quarantine + child-safety holds) meets the current preservation-method requirement.
- [ ] Practise the session-token, id-lookup and hold commands once before the beta. They were verified end to end on a disposable local stack (December 2026); in production, practise only the token and the id lookup, which change nothing.

**Until then:** steps 1–6 and 8 still happen. Then both owners decide together, the same day, how to report: at minimum, the public CyberTipline form, plus law enforcement if anyone is in danger.

---

Sources for section 6: [18 U.S.C. §2258A (uscode.house.gov)](https://uscode.house.gov/us/usc/119-120/t18/s2258A/), [Public Law 118-59, the REPORT Act (congress.gov)](https://www.congress.gov/118/plaws/publ59/PLAW-118publ59.htm), [NCMEC CyberTipline data](https://www.missingkids.org/cybertiplinedata), [archived NCMEC CyberTipline provider page](https://webarchive.library.unt.edu/web/20170118202100/http://www.missingkids.com/cybertipline).
