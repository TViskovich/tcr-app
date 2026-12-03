-- ROLLBACK for supabase/migrations/20261206120000_content_report_escalation.sql
-- NOT a migration (kept outside supabase/migrations so it is never applied by
-- accident). Run only on explicit owner decision, as one transaction, e.g.:
--   supabase db query --linked -f docs/launch/rollback/20261206120000_content_report_escalation.rollback.sql
--
-- Restores the two function bodies exactly as production had them before
-- the migration (captured from production-identical definitions: md5 matched
-- production on 2026-12-03). Re-reports then go back to "already reported"
-- with no escalation.
--
-- Escalated reports KEEP their escalated reason and priority (the guard makes
-- them immutable again), and the three audit columns stay, so no record of
-- what happened is lost. Only the helper functions are dropped.
BEGIN;

CREATE OR REPLACE FUNCTION private.content_reports_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_claim uuid;
BEGIN
  -- 20261124120000: TRUNCATE and DELETE only for a database operator acting
  -- as themselves (no SET ROLE) — never an API role, the service role included.
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    IF session_user = 'postgres' AND current_setting('role') = 'none' THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'content_report_immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.target_type IS DISTINCT FROM OLD.target_type
     OR NEW.target_id IS DISTINCT FROM OLD.target_id
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.details IS DISTINCT FROM OLD.details
     OR NEW.priority IS DISTINCT FROM OLD.priority
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR (NEW.reporter_id IS DISTINCT FROM OLD.reporter_id AND NEW.reporter_id IS NOT NULL)
     OR (NEW.target_owner_id IS DISTINCT FROM OLD.target_owner_id AND NEW.target_owner_id IS NOT NULL) THEN
    RAISE EXCEPTION 'content_report_immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.evidence IS DISTINCT FROM OLD.evidence THEN
    IF NEW.evidence IS NOT NULL OR OLD.evidence_purge_after IS NULL OR OLD.evidence_purge_after > now() THEN
      RAISE EXCEPTION 'content_report_evidence_immutable' USING ERRCODE = '42501';
    END IF;
    -- 20261124120000: a claim from THIS transaction, still leased and unused,
    -- and every eligibility rule re-checked under the legal-hold locks.
    PERFORM private.legal_hold_lock('report', OLD.id);
    IF OLD.target_owner_id IS NOT NULL THEN
      PERFORM private.legal_hold_lock('account', OLD.target_owner_id);
    END IF;
    SELECT c.id INTO v_claim FROM private.retention_purge_claims c
     WHERE c.subject_kind = 'report_evidence' AND c.subject_id = OLD.id AND c.closed_at IS NULL
       AND c.claimed_xact = pg_current_xact_id() AND c.lease_expires_at > clock_timestamp()
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'evidence_purge_claim_required' USING ERRCODE = '42501';
    END IF;
    IF private.report_is_child_safety(OLD.id) THEN
      RAISE EXCEPTION 'evidence_child_safety' USING ERRCODE = '42501';
    END IF;
    IF cardinality(private.report_evidence_purge_blockers(OLD.id)) > 0 THEN
      RAISE EXCEPTION 'evidence_not_eligible' USING ERRCODE = '42501',
        DETAIL = array_to_string(private.report_evidence_purge_blockers(OLD.id), ',');
    END IF;
    UPDATE private.retention_purge_claims SET closed_at = clock_timestamp(), close_reason = 'consumed' WHERE id = v_claim;
    NEW.evidence_purged_at := now();
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$

;

CREATE OR REPLACE FUNCTION private.file_content_report(p_target_type text, p_target_id uuid, p_reason text, p_details text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_reporter uuid := auth.uid();
  v_owner    uuid;
  v_parent   uuid;
  v_evidence jsonb;
  v_visible  boolean := false;
  v_priority text;
  v_details  text := NULLIF(btrim(COALESCE(p_details, '')), '');
  v_row      record;
BEGIN
  IF v_reporter IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment',
                                                     'gallery_comment', 'message', 'collection_item', 'folder') THEN
    RAISE EXCEPTION 'invalid_target_type' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm',
                                           'child_safety', 'scam_fraud', 'impersonation', 'intellectual_property', 'other') THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '22023';
  END IF;
  IF v_details IS NOT NULL AND char_length(v_details) > 500 THEN
    RAISE EXCEPTION 'details_too_long' USING ERRCODE = '22023';
  END IF;
  IF p_target_id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF private.account_is_hidden(v_reporter) THEN
    RAISE EXCEPTION 'account_inactive' USING ERRCODE = '42501';
  END IF;

  -- Owner, evidence and an independent visibility check per type.
  IF p_target_type = 'profile' THEN
    SELECT p.id, p.username, p.display_name, p.bio, p.tagline, p.location, p.website, p.avatar_url
      INTO v_row FROM public.profiles p WHERE p.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.id;
      -- The profile owner must not have blocked the reporter (one-directional rule).
      v_visible := NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE b.blocker_id = v_owner AND b.blocked_id = v_reporter);
      v_evidence := jsonb_build_object('username', v_row.username, 'display_name', private.report_text(v_row.display_name),
        'bio', private.report_text(v_row.bio), 'tagline', private.report_text(v_row.tagline),
        'location', private.report_text(v_row.location), 'website', private.report_text(v_row.website),
        'avatar_url', private.report_text(v_row.avatar_url));
    END IF;
  ELSIF p_target_type = 'post' THEN
    SELECT p.user_id, p.post_type, p.content, p.caption, p.image_url, p.repost_of_post_id, p.quote_of_post_id, p.created_at
      INTO v_row FROM public.posts p WHERE p.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_visible := NOT private.users_blocked(v_reporter, v_owner);
      v_evidence := jsonb_build_object('post_type', v_row.post_type, 'content', private.report_text(v_row.content),
        'caption', private.report_text(v_row.caption), 'image_url', private.report_text(v_row.image_url),
        'repost_of_post_id', v_row.repost_of_post_id, 'quote_of_post_id', v_row.quote_of_post_id, 'created_at', v_row.created_at);
    END IF;
  ELSIF p_target_type = 'comment' THEN
    SELECT c.user_id, c.post_id, c.body, c.created_at, p.user_id AS post_owner
      INTO v_row FROM public.comments c JOIN public.posts p ON p.id = c.post_id WHERE c.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_visible := NOT private.users_blocked(v_reporter, v_owner) AND NOT private.users_blocked(v_reporter, v_row.post_owner)
        AND NOT private.account_is_hidden(v_row.post_owner);
      v_evidence := jsonb_build_object('body', private.report_text(v_row.body), 'post_id', v_row.post_id, 'created_at', v_row.created_at);
    END IF;
  ELSIF p_target_type = 'item_comment' THEN
    SELECT c.user_id, c.item_id, c.body, c.created_at INTO v_row FROM public.item_comments c WHERE c.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_parent := v_row.item_id;
      v_visible := public._item_visible_to(v_parent, v_reporter) AND NOT private.users_blocked(v_reporter, v_owner)
        AND NOT private.users_blocked(v_reporter, (SELECT ci.user_id FROM public.collection_items ci WHERE ci.id = v_parent));
      v_evidence := jsonb_build_object('body', private.report_text(v_row.body), 'item_id', v_row.item_id, 'created_at', v_row.created_at);
    END IF;
  ELSIF p_target_type IN ('folder_comment', 'gallery_comment') THEN
    IF p_target_type = 'folder_comment' THEN
      SELECT c.user_id, c.folder_id, c.body, c.created_at, NULL::text AS player_key INTO v_row FROM public.folder_comments c WHERE c.id = p_target_id;
    ELSE
      SELECT c.user_id, c.folder_id, c.body, c.created_at, c.player_key INTO v_row FROM public.gallery_comments c WHERE c.id = p_target_id;
    END IF;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_parent := v_row.folder_id;
      v_visible := public._folder_visible_to(v_parent, v_reporter) AND NOT private.users_blocked(v_reporter, v_owner)
        AND NOT private.users_blocked(v_reporter, (SELECT f.user_id FROM public.folders f WHERE f.id = v_parent));
      v_evidence := jsonb_build_object('body', private.report_text(v_row.body), 'folder_id', v_row.folder_id,
        'player_key', private.report_text(v_row.player_key), 'created_at', v_row.created_at);
    END IF;
  ELSIF p_target_type = 'message' THEN
    SELECT m.sender_id, m.conversation_id, m.body, m.created_at, m.attachment_type, m.attachment_item_id, m.attachment_storage_path
      INTO v_row FROM public.messages m WHERE m.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.sender_id;
      -- Participants only, conversation not hidden; blocking does NOT
      -- prevent reporting history. Only this one message is captured, and
      -- not the conversation id.
      v_visible := public.is_conversation_participant(v_row.conversation_id, v_reporter)
        AND NOT COALESCE(v_row.conversation_id = ANY (private.hidden_conversation_ids()), false);
      v_evidence := jsonb_build_object('body', private.report_text(v_row.body), 'created_at', v_row.created_at,
        'attachment_type', v_row.attachment_type, 'attachment_item_id', v_row.attachment_item_id,
        'attachment_ref', CASE WHEN v_row.attachment_storage_path IS NULL THEN NULL
                               ELSE jsonb_build_object('bucket', 'dm-attachments', 'path', private.report_text(v_row.attachment_storage_path)) END);
    END IF;
  ELSIF p_target_type = 'collection_item' THEN
    SELECT ci.user_id, ci.title, ci.description, ci.item_type, ci.is_public INTO v_row FROM public.collection_items ci WHERE ci.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_visible := public._item_visible_to(p_target_id, v_reporter) AND NOT private.users_blocked(v_reporter, v_owner);
      v_evidence := jsonb_build_object('title', private.report_text(v_row.title), 'description', private.report_text(v_row.description),
        'item_type', v_row.item_type, 'is_public', v_row.is_public,
        'image_refs', (SELECT COALESCE(jsonb_agg(jsonb_build_object('bucket', 'item-images', 'path', private.report_text(i.storage_path)) ORDER BY i.sort_order, i.created_at), '[]'::jsonb)
                       FROM (SELECT * FROM public.collection_item_images i WHERE i.item_id = p_target_id ORDER BY i.sort_order, i.created_at LIMIT 10) i));
    END IF;
  ELSIF p_target_type = 'folder' THEN
    SELECT f.user_id, f.name, f.description, f.is_public, f.cover_storage_path INTO v_row FROM public.folders f WHERE f.id = p_target_id;
    IF FOUND THEN
      v_owner := v_row.user_id;
      v_visible := public._folder_visible_to(p_target_id, v_reporter) AND NOT private.users_blocked(v_reporter, v_owner);
      v_evidence := jsonb_build_object('name', private.report_text(v_row.name), 'description', private.report_text(v_row.description),
        'is_public', v_row.is_public,
        'cover_ref', CASE WHEN v_row.cover_storage_path IS NULL THEN NULL
                          ELSE jsonb_build_object('bucket', 'item-images', 'path', private.report_text(v_row.cover_storage_path)) END);
    END IF;
  END IF;

  -- Not found, invisible, or the owner's account is hidden: one neutral answer.
  IF v_owner IS NULL OR NOT COALESCE(v_visible, false) OR private.account_is_hidden(v_owner) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_owner = v_reporter THEN
    RAISE EXCEPTION 'cannot_report_self' USING ERRCODE = '22023';
  END IF;

  -- Duplicates and rate limits, serialized per reporter.
  PERFORM pg_advisory_xact_lock(hashtextextended('content_report:' || v_reporter::text, 0));
  IF EXISTS (SELECT 1 FROM public.content_reports r WHERE r.reporter_id = v_reporter AND r.target_type = p_target_type
               AND r.target_id = p_target_id AND r.status IN ('open', 'reviewing')) THEN
    RETURN jsonb_build_object('status', 'received', 'already_reported', true);
  END IF;
  IF (SELECT count(*) FROM public.content_reports r WHERE r.reporter_id = v_reporter AND r.created_at > now() - interval '10 minutes') >= 5
     OR (SELECT count(*) FROM public.content_reports r WHERE r.reporter_id = v_reporter AND r.created_at > now() - interval '24 hours') >= 20 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000';
  END IF;

  v_priority := CASE WHEN p_reason IN ('child_safety', 'self_harm', 'violence') THEN 'urgent' ELSE 'normal' END;
  INSERT INTO public.content_reports (reporter_id, target_type, target_id, target_owner_id, reason, details, evidence, priority)
  VALUES (v_reporter, p_target_type, p_target_id, v_owner, p_reason, v_details,
          jsonb_build_object('v', 1, 'captured_at', now()) || jsonb_strip_nulls(v_evidence), v_priority)
  ON CONFLICT DO NOTHING;
  RETURN jsonb_build_object('status', 'received', 'already_reported', NOT FOUND);
END;
$function$

;

DROP FUNCTION private.content_report_escalation_allowed(public.content_reports, public.content_reports);
DROP FUNCTION private.report_reason_severity(text);

-- Leaves the migration recorded in supabase_migrations.schema_migrations, so
-- a later `supabase db push` does not re-apply it. To re-apply the fix later,
-- write a NEW migration rather than repairing history.
COMMIT;
