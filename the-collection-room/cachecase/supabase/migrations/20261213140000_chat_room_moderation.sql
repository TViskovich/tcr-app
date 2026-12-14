-- CR2C: CacheBooth chat rooms — moderation and room administration
-- (Community Expansion, LOCAL).
--
-- Reuses the existing moderation system; there is no separate one for chat:
--   * content type 'room_message' in content_reports, moderated_content and
--     moderation_actions;
--   * reporting through public.submit_report → private.file_content_report:
--     same reasons, per-reporter rate limits (5 per 10 minutes, 20 per 24
--     hours), one open report per target, urgent escalation, and an evidence
--     snapshot inside the report;
--   * admin_hide_content, admin_remove_content and admin_restore_content act
--     on room messages via moderation_resolve_target;
--   * hidden or removed messages are filtered by the shared restrictive
--     moderation_read_guard (direct reads and list_chat_room_messages), and a
--     retry never returns a moderated message;
--   * every admin decision is logged in the append-only moderation_actions.
--
-- AUTHOR VISIBILITY (for the CR3 frontend): as with every other content type,
-- moderated_ids_for_caller excludes the caller's own content, so an author
-- still reads their own hidden or removed messages through direct reads and
-- list_chat_room_messages (the row carries no moderation flag). Everyone else
-- stops seeing them. The client must not assume an author's message is
-- visible to the room; how to present this is a CR3 decision.
--
-- Shared functions below are the live definitions with ONLY a room_message
-- case added (every existing branch unchanged):
--   private.file_content_report, public.submit_report,
--   private.moderation_target_exists, private.moderation_target_current,
--   private.moderation_resolve_target, public.admin_list_reports,
--   public.admin_report_queue, public.my_moderation_status.
-- Deliberately unchanged: private.legal_hold_subject and
-- private.retention_purge_settle_copy (their type lists cover media-quarantine
-- origins; room messages have no media) and private.queue_media_for_restriction
-- (no media to hold). Legal holds apply to reports and accounts, so a held
-- report keeps its evidence snapshot whatever happens to the message.
--
-- GROUP MESSAGING RECONCILIATION: feature/group-messaging
-- (20261205120000_group_conversations.sql) also replaces
-- private.file_content_report, from a version that predates
-- 20261206120000_content_report_escalation. When it integrates, its 'message'
-- branch changes must be merged into the definition below (keeping the
-- escalation logic and this room_message branch), not applied over it.
--
-- Room administration (global admins only, private.require_admin; room
-- owner and moderator roles grant no administrative power):
--   public.admin_set_chat_room_sanction    mute or ban, temporary or permanent
--   public.admin_lift_chat_room_sanction
--   public.admin_set_chat_room_role       member, moderator or owner
-- A collector's own active restrictions: public.my_chat_room_restrictions
-- (kind, room, since and until only — never the reason, note or admin).

-- ── 1. Content type and audit actions ────────────────────────────────────
ALTER TABLE public.content_reports DROP CONSTRAINT content_reports_target_type_check;
ALTER TABLE public.content_reports ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment', 'gallery_comment', 'message',
                         'collection_item', 'folder', 'room_message'));
ALTER TABLE public.moderated_content DROP CONSTRAINT moderated_content_target_type_check;
ALTER TABLE public.moderated_content ADD CONSTRAINT moderated_content_target_type_check
  CHECK (target_type IN ('post', 'comment', 'item_comment', 'folder_comment', 'gallery_comment', 'message',
                         'collection_item', 'item_image', 'folder', 'profile', 'room_message'));
ALTER TABLE public.moderation_actions DROP CONSTRAINT moderation_actions_target_type_check;
ALTER TABLE public.moderation_actions ADD CONSTRAINT moderation_actions_target_type_check
  CHECK (target_type IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment', 'gallery_comment', 'message',
                         'collection_item', 'folder', 'room_message'));
ALTER TABLE public.moderation_actions DROP CONSTRAINT moderation_actions_action_check;
ALTER TABLE public.moderation_actions ADD CONSTRAINT moderation_actions_action_check
  CHECK (action IN ('claim', 'release', 'resolve', 'reopen', 'hide', 'remove', 'restore', 'clear_profile_fields',
                    'restore_profile_fields', 'release_profile_fields', 'suspend', 'lift_suspension', 'place_legal_hold',
                    'renew_legal_hold', 'request_legal_hold_release', 'release_legal_hold', 'purge_report_evidence',
                    'purge_quarantine_copy', 'room_sanction', 'room_sanction_lift', 'room_role'));

-- ── 2. Shared moderation functions (room_message added) ─────────────────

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
  v_existing public.content_reports;
BEGIN
  IF v_reporter IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment',
                                                     'gallery_comment', 'message', 'collection_item', 'folder', 'room_message') THEN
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
  ELSIF p_target_type = 'room_message' THEN
    -- 20261213140000: a CacheBooth chat room message. The row is locked (FOR
    -- SHARE) against a concurrent author deletion, which takes FOR UPDATE:
    -- either the deletion commits first and the message is gone (not_found),
    -- or this report captures the text first and the deletion waits. Evidence
    -- lives in the report, so a later deletion cannot remove it.
    SELECT m.sender_id, m.room_id, m.body, m.created_at
      INTO v_row FROM public.chat_room_messages m WHERE m.id = p_target_id AND m.deleted_at IS NULL FOR SHARE;
    IF FOUND THEN
      v_owner := v_row.sender_id;
      -- The reporter must be able to read the room now (launch gate, access,
      -- bans) and the two must not be blocked (blocked messages are hidden).
      v_visible := private.can_read_chat_room(v_row.room_id) AND NOT private.users_blocked(v_reporter, v_owner);
      v_evidence := jsonb_build_object('body', private.report_text(v_row.body), 'room_id', v_row.room_id,
        'created_at', v_row.created_at);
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
  SELECT r.* INTO v_existing FROM public.content_reports r
   WHERE r.reporter_id = v_reporter AND r.target_type = p_target_type
     AND r.target_id = p_target_id AND r.status IN ('open', 'reviewing')
   FOR UPDATE;
  IF FOUND THEN
    -- 20261206120000: still one open report per reporter and target, but a
    -- more serious urgent reason escalates it (never downgrades it). The same
    -- neutral answer either way. See private.content_report_escalation_allowed.
    IF private.report_reason_severity(p_reason) >= 2
       AND private.report_reason_severity(p_reason) > private.report_reason_severity(v_existing.reason) THEN
      PERFORM set_config('cachecase.report_escalation', v_existing.id::text, true);
      UPDATE public.content_reports r
         SET reason = p_reason,
             priority = 'urgent',
             escalated_from_reason = COALESCE(r.escalated_from_reason, r.reason),
             escalated_at = now(),
             escalation_details = COALESCE(v_details, r.escalation_details)
       WHERE r.id = v_existing.id;
      PERFORM set_config('cachecase.report_escalation', '', true);
    END IF;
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
$function$;

CREATE OR REPLACE FUNCTION public.submit_report(p_target_type text, p_target_id uuid, p_reason text, p_details text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_seen boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  v_seen := CASE p_target_type
    WHEN 'profile'         THEN EXISTS (SELECT 1 FROM public.profiles t WHERE t.id = p_target_id)
    WHEN 'post'            THEN EXISTS (SELECT 1 FROM public.posts t WHERE t.id = p_target_id)
    WHEN 'comment'         THEN EXISTS (SELECT 1 FROM public.comments t WHERE t.id = p_target_id)
    WHEN 'item_comment'    THEN EXISTS (SELECT 1 FROM public.item_comments t WHERE t.id = p_target_id)
    WHEN 'folder_comment'  THEN EXISTS (SELECT 1 FROM public.folder_comments t WHERE t.id = p_target_id)
    WHEN 'gallery_comment' THEN EXISTS (SELECT 1 FROM public.gallery_comments t WHERE t.id = p_target_id)
    WHEN 'message'         THEN EXISTS (SELECT 1 FROM public.messages t WHERE t.id = p_target_id)
    WHEN 'collection_item' THEN EXISTS (SELECT 1 FROM public.collection_items t WHERE t.id = p_target_id)
    WHEN 'folder'          THEN EXISTS (SELECT 1 FROM public.folders t WHERE t.id = p_target_id)
    WHEN 'room_message'    THEN EXISTS (SELECT 1 FROM public.chat_room_messages t WHERE t.id = p_target_id)
    ELSE NULL
  END;
  IF v_seen IS NULL THEN
    RAISE EXCEPTION 'invalid_target_type' USING ERRCODE = '22023';
  END IF;
  IF NOT v_seen THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  RETURN private.file_content_report(p_target_type, p_target_id, p_reason, p_details);
END;
$function$;

CREATE OR REPLACE FUNCTION private.moderation_target_exists(p_type text, p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT CASE p_type
    WHEN 'profile'         THEN EXISTS (SELECT 1 FROM public.profiles t WHERE t.id = p_id)
    WHEN 'post'            THEN EXISTS (SELECT 1 FROM public.posts t WHERE t.id = p_id)
    WHEN 'comment'         THEN EXISTS (SELECT 1 FROM public.comments t WHERE t.id = p_id)
    WHEN 'item_comment'    THEN EXISTS (SELECT 1 FROM public.item_comments t WHERE t.id = p_id)
    WHEN 'folder_comment'  THEN EXISTS (SELECT 1 FROM public.folder_comments t WHERE t.id = p_id)
    WHEN 'gallery_comment' THEN EXISTS (SELECT 1 FROM public.gallery_comments t WHERE t.id = p_id)
    WHEN 'message'         THEN EXISTS (SELECT 1 FROM public.messages t WHERE t.id = p_id)
    WHEN 'collection_item' THEN EXISTS (SELECT 1 FROM public.collection_items t WHERE t.id = p_id)
    WHEN 'folder'          THEN EXISTS (SELECT 1 FROM public.folders t WHERE t.id = p_id)
    WHEN 'room_message'    THEN EXISTS (SELECT 1 FROM public.chat_room_messages t WHERE t.id = p_id AND t.deleted_at IS NULL)
    ELSE false
  END;
$function$;

CREATE OR REPLACE FUNCTION private.moderation_target_current(p_type text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE
  v jsonb;
BEGIN
  IF p_type = 'profile' THEN
    SELECT jsonb_build_object('username', p.username, 'display_name', private.report_text(p.display_name),
      'bio', private.report_text(p.bio), 'tagline', private.report_text(p.tagline), 'location', private.report_text(p.location),
      'website', private.report_text(p.website), 'avatar_url', private.report_text(p.avatar_url))
      INTO v FROM public.profiles p WHERE p.id = p_id;
  ELSIF p_type = 'post' THEN
    SELECT jsonb_build_object('post_type', p.post_type, 'content', private.report_text(p.content), 'caption', private.report_text(p.caption),
      'image_url', private.report_text(p.image_url), 'repost_of_post_id', p.repost_of_post_id, 'quote_of_post_id', p.quote_of_post_id,
      'created_at', p.created_at)
      INTO v FROM public.posts p WHERE p.id = p_id;
  ELSIF p_type = 'comment' THEN
    SELECT jsonb_build_object('body', private.report_text(c.body), 'post_id', c.post_id, 'created_at', c.created_at)
      INTO v FROM public.comments c WHERE c.id = p_id;
  ELSIF p_type = 'item_comment' THEN
    SELECT jsonb_build_object('body', private.report_text(c.body), 'item_id', c.item_id, 'created_at', c.created_at)
      INTO v FROM public.item_comments c WHERE c.id = p_id;
  ELSIF p_type = 'folder_comment' THEN
    SELECT jsonb_build_object('body', private.report_text(c.body), 'folder_id', c.folder_id, 'created_at', c.created_at)
      INTO v FROM public.folder_comments c WHERE c.id = p_id;
  ELSIF p_type = 'gallery_comment' THEN
    SELECT jsonb_build_object('body', private.report_text(c.body), 'folder_id', c.folder_id,
      'player_key', private.report_text(c.player_key), 'created_at', c.created_at)
      INTO v FROM public.gallery_comments c WHERE c.id = p_id;
  ELSIF p_type = 'message' THEN
    SELECT jsonb_build_object('body', private.report_text(m.body), 'created_at', m.created_at,
      'attachment_type', m.attachment_type, 'attachment_item_id', m.attachment_item_id,
      'attachment_ref', private.moderation_media_ref(CASE WHEN m.attachment_storage_path IS NULL THEN NULL
                          ELSE jsonb_build_object('bucket', 'dm-attachments', 'path', m.attachment_storage_path) END))
      INTO v FROM public.messages m WHERE m.id = p_id;
  ELSIF p_type = 'collection_item' THEN
    SELECT jsonb_build_object('title', private.report_text(ci.title), 'description', private.report_text(ci.description),
      'item_type', ci.item_type, 'is_public', ci.is_public,
      'image_count', (SELECT count(*) FROM public.collection_item_images i WHERE i.item_id = ci.id))
      INTO v FROM public.collection_items ci WHERE ci.id = p_id;
  ELSIF p_type = 'folder' THEN
    SELECT jsonb_build_object('name', private.report_text(f.name), 'description', private.report_text(f.description),
      'is_public', f.is_public, 'has_cover', f.cover_storage_path IS NOT NULL OR f.cover_image_url IS NOT NULL)
      INTO v FROM public.folders f WHERE f.id = p_id;
  ELSIF p_type = 'room_message' THEN
    SELECT jsonb_build_object('body', private.report_text(m.body), 'room_id', m.room_id, 'created_at', m.created_at,
      'deleted_at', m.deleted_at)
      INTO v FROM public.chat_room_messages m WHERE m.id = p_id;
  END IF;
  RETURN jsonb_strip_nulls(v);
END;
$function$;

CREATE OR REPLACE FUNCTION private.moderation_resolve_target(r content_reports, p_image_index integer, OUT m_type text, OUT m_id uuid, OUT m_owner uuid)
 RETURNS record
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  v_path text;
BEGIN
  IF r.target_type = 'profile' THEN
    RAISE EXCEPTION 'unsupported_target' USING ERRCODE = '22023';
  END IF;
  IF p_image_index IS NOT NULL THEN
    IF r.target_type <> 'collection_item' OR p_image_index < 0 THEN
      RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
    END IF;
    IF r.evidence IS NULL THEN
      RAISE EXCEPTION 'evidence_unavailable' USING ERRCODE = 'PT409';
    END IF;
    v_path := r.evidence -> 'image_refs' -> p_image_index ->> 'path';
    IF v_path IS NULL THEN
      RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
    END IF;
    m_type := 'item_image';
    SELECT i.id, ci.user_id INTO m_id, m_owner
      FROM public.collection_item_images i JOIN public.collection_items ci ON ci.id = i.item_id
     WHERE i.item_id = r.target_id AND i.storage_path = v_path
     LIMIT 1 FOR SHARE OF i;
  ELSE
    m_type := r.target_type;
    m_id := r.target_id;
    CASE r.target_type
      WHEN 'post'            THEN SELECT t.user_id INTO m_owner FROM public.posts t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'comment'         THEN SELECT t.user_id INTO m_owner FROM public.comments t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'item_comment'    THEN SELECT t.user_id INTO m_owner FROM public.item_comments t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'folder_comment'  THEN SELECT t.user_id INTO m_owner FROM public.folder_comments t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'gallery_comment' THEN SELECT t.user_id INTO m_owner FROM public.gallery_comments t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'message'         THEN SELECT t.sender_id INTO m_owner FROM public.messages t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'collection_item' THEN SELECT t.user_id INTO m_owner FROM public.collection_items t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'folder'          THEN SELECT t.user_id INTO m_owner FROM public.folders t WHERE t.id = r.target_id FOR SHARE;
      WHEN 'room_message'    THEN SELECT t.sender_id INTO m_owner FROM public.chat_room_messages t
                                   WHERE t.id = r.target_id AND t.deleted_at IS NULL FOR SHARE;
    END CASE;
    IF NOT FOUND THEN
      m_id := NULL;
    END IF;
  END IF;
  IF m_id IS NULL THEN
    RAISE EXCEPTION 'target_not_found' USING ERRCODE = 'PT409';
  END IF;
  -- Serialize every action on this piece of content (two admins acting on
  -- two different reports about it).
  PERFORM pg_advisory_xact_lock(hashtextextended('moderation:' || m_type || ':' || m_id::text, 0));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_reports(p_statuses text[] DEFAULT ARRAY['open'::text, 'reviewing'::text], p_priority text DEFAULT NULL::text, p_target_type text DEFAULT NULL::text, p_limit integer DEFAULT 25, p_cursor jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_admin   uuid := private.require_admin();
  v_pending boolean;
  v_rank    integer;
  v_t       timestamptz;
  v_id      uuid;
  v_items   jsonb;
  v_last    jsonb;
  v_next    jsonb := NULL;
BEGIN
  IF p_statuses IS NULL OR cardinality(p_statuses) NOT BETWEEN 1 AND 4 OR array_position(p_statuses, NULL) IS NOT NULL
     OR NOT (p_statuses <@ ARRAY['open', 'reviewing', 'actioned', 'dismissed']) THEN
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  IF p_statuses <@ ARRAY['open', 'reviewing'] THEN
    v_pending := true;
  ELSIF p_statuses <@ ARRAY['actioned', 'dismissed'] THEN
    v_pending := false;
  ELSE
    RAISE EXCEPTION 'invalid_status' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('normal', 'urgent') THEN
    RAISE EXCEPTION 'invalid_priority' USING ERRCODE = '22023';
  END IF;
  IF p_target_type IS NOT NULL AND p_target_type NOT IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment',
                                                          'gallery_comment', 'message', 'collection_item', 'folder', 'room_message') THEN
    RAISE EXCEPTION 'invalid_target_type' USING ERRCODE = '22023';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'invalid_limit' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    BEGIN
      v_t := (p_cursor ->> 't')::timestamptz;
      v_id := (p_cursor ->> 'id')::uuid;
      v_rank := (p_cursor ->> 'r')::integer;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'invalid_cursor' USING ERRCODE = '22023';
    END;
    IF jsonb_typeof(p_cursor) <> 'object' OR v_t IS NULL OR v_id IS NULL
       OR (v_pending AND v_rank IS DISTINCT FROM 0 AND v_rank IS DISTINCT FROM 1) OR (NOT v_pending AND v_rank IS NOT NULL) THEN
      RAISE EXCEPTION 'invalid_cursor' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_pending THEN
    SELECT COALESCE(jsonb_agg(private.moderation_list_item(q.rep, v_admin) ORDER BY q.rk, q.created_at, q.id), '[]'::jsonb)
      INTO v_items
      FROM (SELECT c AS rep, (c.priority <> 'urgent')::integer AS rk, c.created_at, c.id
              FROM public.content_reports c
             WHERE c.status = ANY (p_statuses)
               AND (p_priority IS NULL OR c.priority = p_priority)
               AND (p_target_type IS NULL OR c.target_type = p_target_type)
               AND (p_cursor IS NULL OR ((c.priority <> 'urgent')::integer, c.created_at, c.id) > (v_rank, v_t, v_id))
             ORDER BY 2, 3, 4
             LIMIT p_limit + 1) q;
  ELSE
    SELECT COALESCE(jsonb_agg(private.moderation_list_item(q.rep, v_admin) ORDER BY q.reviewed_at DESC, q.id DESC), '[]'::jsonb)
      INTO v_items
      FROM (SELECT c AS rep, c.reviewed_at, c.id
              FROM public.content_reports c
             WHERE c.status = ANY (p_statuses)
               AND (p_priority IS NULL OR c.priority = p_priority)
               AND (p_target_type IS NULL OR c.target_type = p_target_type)
               AND (p_cursor IS NULL OR (c.reviewed_at, c.id) < (v_t, v_id))
             ORDER BY 2 DESC, 3 DESC
             LIMIT p_limit + 1) q;
  END IF;

  IF jsonb_array_length(v_items) > p_limit THEN
    v_items := v_items - p_limit;                 -- drop the look-ahead row
    v_last := v_items -> (p_limit - 1);
    v_next := CASE WHEN v_pending
      THEN jsonb_build_object('r', CASE WHEN v_last ->> 'priority' = 'urgent' THEN 0 ELSE 1 END,
                              't', v_last -> 'created_at', 'id', v_last -> 'id')
      ELSE jsonb_build_object('t', v_last -> 'reviewed_at', 'id', v_last -> 'id') END;
  END IF;
  RETURN jsonb_build_object('items', v_items, 'next_cursor', v_next);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_report_queue(p_view text DEFAULT 'open'::text, p_target_type text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_priority text DEFAULT NULL::text, p_age text DEFAULT NULL::text, p_sort text DEFAULT NULL::text, p_limit integer DEFAULT 25, p_cursor jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_admin    uuid := private.require_admin();
  v_resolved boolean;
  v_sort     text;
  v_asc      boolean;
  v_lo       timestamptz;
  v_hi       timestamptz;
  v_rank     integer;
  v_t        timestamptz;
  v_id       uuid;
  v_items    jsonb;
  v_last     jsonb;
  v_next     jsonb := NULL;
  v_counts   jsonb := NULL;
BEGIN
  IF p_view IS NULL OR p_view NOT IN ('open', 'claimed', 'mine', 'reopened', 'actioned', 'dismissed') THEN
    RAISE EXCEPTION 'invalid_view' USING ERRCODE = '22023';
  END IF;
  v_resolved := p_view IN ('actioned', 'dismissed');
  IF p_target_type IS NOT NULL AND p_target_type NOT IN ('profile', 'post', 'comment', 'item_comment', 'folder_comment',
                                                          'gallery_comment', 'message', 'collection_item', 'folder', 'room_message') THEN
    RAISE EXCEPTION 'invalid_target_type' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NOT NULL AND p_reason NOT IN ('spam', 'harassment', 'hate', 'sexual', 'violence', 'self_harm',
                                                'child_safety', 'scam_fraud', 'impersonation', 'intellectual_property', 'other') THEN
    RAISE EXCEPTION 'invalid_reason' USING ERRCODE = '22023';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('normal', 'urgent') THEN
    RAISE EXCEPTION 'invalid_priority' USING ERRCODE = '22023';
  END IF;
  IF p_age IS NOT NULL AND p_age NOT IN ('under_24h', '1_to_7d', 'over_7d') THEN
    RAISE EXCEPTION 'invalid_age' USING ERRCODE = '22023';
  END IF;
  v_sort := COALESCE(p_sort, CASE WHEN v_resolved THEN 'newest' ELSE 'priority' END);
  IF v_sort NOT IN ('priority', 'oldest', 'newest') OR (v_resolved AND v_sort = 'priority') THEN
    RAISE EXCEPTION 'invalid_sort' USING ERRCODE = '22023';
  END IF;
  v_asc := v_sort IN ('priority', 'oldest');
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'invalid_limit' USING ERRCODE = '22023';
  END IF;
  IF p_cursor IS NOT NULL THEN
    BEGIN
      v_t := (p_cursor ->> 't')::timestamptz;
      v_id := (p_cursor ->> 'id')::uuid;
      v_rank := (p_cursor ->> 'r')::integer;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'invalid_cursor' USING ERRCODE = '22023';
    END;
    IF jsonb_typeof(p_cursor) <> 'object' OR v_t IS NULL OR v_id IS NULL OR v_rank IS NULL
       OR p_cursor ->> 'v' IS DISTINCT FROM p_view OR p_cursor ->> 's' IS DISTINCT FROM v_sort
       OR v_rank NOT IN (0, 1) OR (v_sort <> 'priority' AND v_rank <> 0) THEN
      RAISE EXCEPTION 'invalid_cursor' USING ERRCODE = '22023';
    END IF;
  END IF;
  v_lo := CASE p_age WHEN '1_to_7d' THEN now() - interval '7 days' WHEN 'under_24h' THEN now() - interval '24 hours' END;
  v_hi := CASE p_age WHEN '1_to_7d' THEN now() - interval '24 hours' WHEN 'over_7d' THEN now() - interval '7 days' END;

  WITH base AS (
    SELECT c AS rep,
           CASE WHEN v_sort = 'priority' THEN (c.priority <> 'urgent')::integer ELSE 0 END AS rk,
           CASE WHEN v_resolved THEN c.reviewed_at ELSE c.created_at END AS t,
           c.id
      FROM public.content_reports c
     WHERE CASE p_view
             WHEN 'open'      THEN c.status = 'open'
             WHEN 'claimed'   THEN c.status = 'reviewing'
             WHEN 'mine'      THEN c.status = 'reviewing' AND c.claimed_by = v_admin
             WHEN 'reopened'  THEN c.status IN ('open', 'reviewing')
                                   AND EXISTS (SELECT 1 FROM public.moderation_actions a WHERE a.report_id = c.id AND a.action = 'reopen')
             WHEN 'actioned'  THEN c.status = 'actioned'
             WHEN 'dismissed' THEN c.status = 'dismissed'
           END
       AND (p_target_type IS NULL OR c.target_type = p_target_type)
       AND (p_reason IS NULL OR c.reason = p_reason)
       AND (p_priority IS NULL OR c.priority = p_priority)
       AND (v_lo IS NULL OR c.created_at >= v_lo)
       AND (v_hi IS NULL OR c.created_at < v_hi)
  ), page AS (
    SELECT * FROM base b
     WHERE v_asc AND (p_cursor IS NULL OR (b.rk, b.t, b.id) > (v_rank, v_t, v_id))
     ORDER BY b.rk, b.t, b.id
     LIMIT p_limit + 1
  ), page_desc AS (
    SELECT * FROM base b
     WHERE NOT v_asc AND (p_cursor IS NULL OR (b.rk, b.t, b.id) < (v_rank, v_t, v_id))
     ORDER BY b.rk DESC, b.t DESC, b.id DESC
     LIMIT p_limit + 1
  )
  SELECT COALESCE(jsonb_agg(private.report_review_row(x.rep, v_admin) || jsonb_build_object('_k', jsonb_build_object('r', x.rk, 't', x.t))
                            ORDER BY x.n), '[]'::jsonb)
    INTO v_items
    FROM (SELECT p.*, row_number() OVER (ORDER BY p.rk, p.t, p.id) AS n FROM page p
          UNION ALL
          SELECT d.*, row_number() OVER (ORDER BY d.rk DESC, d.t DESC, d.id DESC) AS n FROM page_desc d) x;

  IF jsonb_array_length(v_items) > p_limit THEN
    v_items := v_items - p_limit;                 -- drop the look-ahead row
    v_last := v_items -> (p_limit - 1);
    v_next := jsonb_build_object('v', p_view, 's', v_sort, 'r', v_last -> '_k' -> 'r', 't', v_last -> '_k' -> 't', 'id', v_last -> 'id');
  END IF;
  SELECT COALESCE(jsonb_agg(e - '_k' ORDER BY n), '[]'::jsonb) INTO v_items
    FROM jsonb_array_elements(v_items) WITH ORDINALITY x (e, n);

  IF p_cursor IS NULL THEN
    SELECT jsonb_build_object(
        'open', count(*) FILTER (WHERE c.status = 'open'),
        'claimed', count(*) FILTER (WHERE c.status = 'reviewing'),
        'mine', count(*) FILTER (WHERE c.status = 'reviewing' AND c.claimed_by = v_admin),
        'reopened', count(*) FILTER (WHERE private.report_review_reopens(c.id) > 0),
        'urgent', count(*) FILTER (WHERE c.priority = 'urgent'),
        'child_safety', count(*) FILTER (WHERE private.report_is_child_safety(c.id)))
      INTO v_counts
      FROM public.content_reports c
     WHERE c.status IN ('open', 'reviewing');
  END IF;
  RETURN jsonb_build_object('items', v_items, 'next_cursor', v_next, 'counts', v_counts);
END;
$function$;

CREATE OR REPLACE FUNCTION public.my_moderation_status(p_target_type text, p_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('post', 'comment', 'item_comment', 'folder_comment', 'gallery_comment',
                                                     'message', 'collection_item', 'item_image', 'folder', 'room_message') THEN
    RAISE EXCEPTION 'invalid_target_type' USING ERRCODE = '22023';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) > 200 THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
  END IF;
  RETURN (SELECT COALESCE(jsonb_agg(jsonb_build_object('target_type', m.target_type, 'target_id', m.target_id,
                                                       'state', m.state, 'since', m.created_at) ORDER BY m.created_at), '[]'::jsonb)
            FROM public.moderated_content m
           WHERE m.target_type = p_target_type AND m.target_id = ANY (p_ids)
             AND m.owner_id = v_uid AND m.lifted_at IS NULL);
END;
$function$;

-- ── 3. Filtering moderated messages ──────────────────────────────────────
-- The same restrictive guard as every other moderated table: hidden or
-- removed messages disappear for everyone except their author (who can see
-- the state with my_moderation_status('room_message', ids)). Evaluated once
-- per statement.
CREATE POLICY moderation_read_guard ON public.chat_room_messages AS RESTRICTIVE FOR SELECT TO public
  USING (NOT COALESCE(id = ANY ((SELECT private.moderated_ids_for_caller('room_message'))::uuid[]), false));

CREATE FUNCTION private.chat_room_message_moderated(p_message_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.moderated_content m
                  WHERE m.target_type = 'room_message' AND m.target_id = p_message_id AND m.lifted_at IS NULL);
$$;
REVOKE ALL ON FUNCTION private.chat_room_message_moderated(uuid) FROM PUBLIC, anon, authenticated;

-- send_chat_room_message (20261213130000), unchanged except for the retry check above.
CREATE OR REPLACE FUNCTION public.send_chat_room_message(p_room_id uuid, p_body text, p_client_nonce uuid)
RETURNS TABLE (
  id uuid, room_id uuid, sender_id uuid, body text, created_at timestamptz,
  sender_username text, sender_display_name text, sender_avatar_url text, sender_badge text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid      uuid;
  v_room     public.chat_rooms%ROWTYPE;
  v_existing public.chat_room_messages%ROWTYPE;
  v_id       uuid;
  v_now      timestamptz;
  v_last     timestamptz;
  v_recent   integer;
  v_hour     integer;
  v_oldest   timestamptz;
BEGIN
  v_uid := private.chat_require_active_caller();
  IF p_room_id IS NULL OR p_client_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023', HINT = 'A room and a client nonce are required.';
  END IF;
  IF NOT private.can_read_chat_room(p_room_id) THEN
    RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
  END IF;

  -- One sender at a time: retries, rate limits and slow mode are evaluated
  -- against everything this collector has committed.
  PERFORM pg_advisory_xact_lock(hashtextextended('chat_room_send:' || v_uid::text, 0));

  SELECT * INTO v_existing FROM public.chat_room_messages m
   WHERE m.sender_id = v_uid AND m.room_id = p_room_id AND m.client_nonce = p_client_nonce;
  IF FOUND THEN
    IF v_existing.deleted_at IS NOT NULL OR v_existing.body IS DISTINCT FROM p_body THEN
      RAISE EXCEPTION 'chat_nonce_conflict' USING ERRCODE = '23505',
        HINT = 'This client nonce was already used for a different message.';
    END IF;
    -- 20261213140000: a hidden or removed message is never returned by a retry.
    IF private.chat_room_message_moderated(v_existing.id) THEN
      RAISE EXCEPTION 'chat_message_unavailable' USING ERRCODE = '42501';
    END IF;
    v_id := v_existing.id;
  ELSE
    IF p_body IS NULL OR NOT private.chat_text_has_content(p_body) THEN
      RAISE EXCEPTION 'chat_message_empty' USING ERRCODE = '22023';
    END IF;
    IF char_length(p_body) > 2000 THEN
      RAISE EXCEPTION 'chat_message_too_long' USING ERRCODE = '22023', HINT = 'Messages are limited to 2000 characters.';
    END IF;

    SELECT * INTO v_room FROM public.chat_rooms r WHERE r.id = p_room_id;
    IF v_room.status <> 'active' THEN
      RAISE EXCEPTION 'chat_room_read_only' USING ERRCODE = '42501';
    END IF;
    IF private.chat_room_has_active_sanction(p_room_id, v_uid, 'mute') THEN
      RAISE EXCEPTION 'chat_muted' USING ERRCODE = '42501';
    END IF;
    IF NOT private.can_send_chat_room(p_room_id) THEN   -- the combined check, as a backstop
      RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
    END IF;

    -- Rolling windows across all rooms, deleted messages included.
    v_now := clock_timestamp();
    SELECT count(*) FILTER (WHERE m.created_at > v_now - interval '30 seconds'),
           count(*),
           min(m.created_at) FILTER (WHERE m.created_at > v_now - interval '30 seconds')
      INTO v_recent, v_hour, v_oldest
      FROM public.chat_room_messages m
     WHERE m.sender_id = v_uid AND m.created_at > v_now - interval '1 hour';
    IF v_recent >= 8 THEN
      RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000',
        DETAIL = 'retry_after_seconds=' || greatest(1, ceil(extract(epoch FROM (v_oldest + interval '30 seconds' - v_now))))::int;
    END IF;
    IF v_hour >= 120 THEN
      SELECT m.created_at INTO v_oldest FROM public.chat_room_messages m
       WHERE m.sender_id = v_uid AND m.created_at > v_now - interval '1 hour'
       ORDER BY m.created_at OFFSET v_hour - 120 LIMIT 1;
      RAISE EXCEPTION 'rate_limited' USING ERRCODE = '54000',
        DETAIL = 'retry_after_seconds=' || greatest(1, ceil(extract(epoch FROM (v_oldest + interval '1 hour' - v_now))))::int;
    END IF;

    IF v_room.slow_mode_seconds > 0 THEN
      SELECT max(m.created_at) INTO v_last FROM public.chat_room_messages m
       WHERE m.sender_id = v_uid AND m.room_id = p_room_id;
      IF v_last IS NOT NULL AND v_last > v_now - make_interval(secs => v_room.slow_mode_seconds) THEN
        RAISE EXCEPTION 'slow_mode' USING ERRCODE = '54000',
          DETAIL = 'retry_after_seconds=' || greatest(1, ceil(extract(epoch FROM
                     (v_last + make_interval(secs => v_room.slow_mode_seconds) - v_now))))::int;
      END IF;
    END IF;

    IF v_room.access = 'open' THEN
      INSERT INTO public.chat_room_members (room_id, user_id) VALUES (p_room_id, v_uid)
      ON CONFLICT ON CONSTRAINT chat_room_members_pkey DO NOTHING;
    END IF;

    INSERT INTO public.chat_room_messages (room_id, sender_id, body, client_nonce)
    VALUES (p_room_id, v_uid, p_body, p_client_nonce)
    RETURNING chat_room_messages.id INTO v_id;
  END IF;

  RETURN QUERY
  SELECT m.id, m.room_id, m.sender_id, m.body, m.created_at,
         p.username, p.display_name, p.avatar_url,
         CASE mb.role WHEN 'owner' THEN 'admin' WHEN 'moderator' THEN 'moderator' END
    FROM public.chat_room_messages m
    LEFT JOIN public.profiles p ON p.id = m.sender_id
    LEFT JOIN public.chat_room_members mb ON mb.room_id = m.room_id AND mb.user_id = m.sender_id
   WHERE m.id = v_id;
END;
$$;

-- ── 4. Administration ────────────────────────────────────────────────────
-- Expired sanctions are closed when the next decision about the same
-- collector and room is made (bookkeeping only: an expired sanction already
-- stopped applying at expires_at).
CREATE FUNCTION private.close_expired_chat_room_sanctions(p_room_id uuid, p_user_id uuid)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
  UPDATE public.chat_room_sanctions s SET lifted_at = s.expires_at, lift_reason = 'expired'
   WHERE s.room_id = p_room_id AND s.user_id = p_user_id AND s.lifted_at IS NULL
     AND s.expires_at IS NOT NULL AND s.expires_at <= now();
$$;

CREATE FUNCTION private.chat_room_sanction_view(s public.chat_room_sanctions)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT jsonb_build_object('sanction_id', s.id, 'room_id', s.room_id, 'user_id', s.user_id, 'kind', s.kind,
    'reason_code', s.reason, 'created_at', s.created_at, 'expires_at', s.expires_at, 'indefinite', s.expires_at IS NULL,
    'lifted_at', s.lifted_at, 'lift_reason', s.lift_reason,
    'active', s.lifted_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now()));
$$;
REVOKE ALL ON FUNCTION private.close_expired_chat_room_sanctions(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_sanction_view(public.chat_room_sanctions) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.admin_set_chat_room_sanction(
  p_room_id uuid, p_user_id uuid, p_kind text, p_reason_code text,
  p_expires_at timestamptz DEFAULT NULL, p_note text DEFAULT NULL, p_report_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
  v_note  text := private.moderation_note(p_note);
  r       public.content_reports;
  s       public.chat_room_sanctions;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('mute', 'ban') THEN
    RAISE EXCEPTION 'invalid_kind' USING ERRCODE = '22023';
  END IF;
  -- Room sanctions use the account-suspension reason codes.
  IF NOT private.moderation_reason_valid('suspend', p_reason_code) THEN
    RAISE EXCEPTION 'invalid_reason_code' USING ERRCODE = '22023';
  END IF;
  IF p_expires_at IS NOT NULL AND (p_expires_at < now() + interval '5 minutes' OR p_expires_at > now() + interval '366 days') THEN
    RAISE EXCEPTION 'invalid_expiry' USING ERRCODE = '22023',
      HINT = 'A temporary room sanction lasts between 5 minutes and 1 year; omit the expiry for a permanent one.';
  END IF;
  IF p_room_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
  END IF;
  IF p_user_id = v_admin THEN
    RAISE EXCEPTION 'cannot_sanction_self' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p_user_id) THEN
    RAISE EXCEPTION 'cannot_sanction_admin' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'PT404';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chat_rooms c WHERE c.id = p_room_id) THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF p_report_id IS NOT NULL THEN
    SELECT * INTO r FROM public.content_reports c WHERE c.id = p_report_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'report_not_found' USING ERRCODE = 'PT404';
    END IF;
    IF r.target_owner_id IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'report_mismatch' USING ERRCODE = '22023';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('chat_room_sanction:' || p_room_id::text || ':' || p_user_id::text, 0));
  PERFORM private.close_expired_chat_room_sanctions(p_room_id, p_user_id);
  IF EXISTS (SELECT 1 FROM public.chat_room_sanctions x
              WHERE x.room_id = p_room_id AND x.user_id = p_user_id AND x.kind = p_kind AND x.lifted_at IS NULL) THEN
    RAISE EXCEPTION 'already_sanctioned' USING ERRCODE = 'PT409';
  END IF;

  INSERT INTO public.chat_room_sanctions (room_id, user_id, kind, reason, created_by, expires_at)
  VALUES (p_room_id, p_user_id, p_kind, p_reason_code, v_admin, p_expires_at)
  RETURNING * INTO s;
  INSERT INTO public.moderation_actions (admin_id, report_id, action, target_type, target_id, target_owner_id,
                                         reason_code, note, metadata)
  VALUES (v_admin, p_report_id, 'room_sanction', 'profile', p_user_id, p_user_id, p_reason_code, v_note,
          jsonb_build_object('room_id', p_room_id, 'sanction_id', s.id, 'kind', p_kind,
                             'expires_at', s.expires_at, 'indefinite', s.expires_at IS NULL));
  RETURN private.chat_room_sanction_view(s);
END;
$$;

CREATE FUNCTION public.admin_lift_chat_room_sanction(p_sanction_id uuid, p_reason_code text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
  v_note  text := private.moderation_note(p_note);
  s       public.chat_room_sanctions;
BEGIN
  IF NOT private.moderation_reason_valid('unsuspend', p_reason_code) THEN
    RAISE EXCEPTION 'invalid_reason_code' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO s FROM public.chat_room_sanctions x WHERE x.id = p_sanction_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'PT404';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('chat_room_sanction:' || s.room_id::text || ':' || s.user_id::text, 0));
  SELECT * INTO s FROM public.chat_room_sanctions x WHERE x.id = p_sanction_id FOR UPDATE;
  IF s.lifted_at IS NOT NULL OR (s.expires_at IS NOT NULL AND s.expires_at <= now()) THEN
    RAISE EXCEPTION 'not_active' USING ERRCODE = 'PT409';
  END IF;

  UPDATE public.chat_room_sanctions x
     SET lifted_at = now(), lifted_by = v_admin, lift_reason = p_reason_code
   WHERE x.id = p_sanction_id
  RETURNING * INTO s;
  INSERT INTO public.moderation_actions (admin_id, action, target_type, target_id, target_owner_id, reason_code, note, metadata)
  VALUES (v_admin, 'room_sanction_lift', 'profile', s.user_id, s.user_id, p_reason_code, v_note,
          jsonb_build_object('room_id', s.room_id, 'sanction_id', s.id, 'kind', s.kind));
  RETURN private.chat_room_sanction_view(s);
END;
$$;

CREATE FUNCTION public.admin_set_chat_room_role(p_room_id uuid, p_user_id uuid, p_role text, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
  v_note  text := private.moderation_note(p_note);
  v_prev  text;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('member', 'moderator', 'owner') THEN
    RAISE EXCEPTION 'invalid_role' USING ERRCODE = '22023';
  END IF;
  IF p_room_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.chat_rooms c WHERE c.id = p_room_id) THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'PT404';
  END IF;
  IF p_role <> 'member' AND private.account_is_hidden(p_user_id) THEN
    RAISE EXCEPTION 'account_unavailable' USING ERRCODE = 'PT409';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('chat_room_role:' || p_room_id::text || ':' || p_user_id::text, 0));
  SELECT m.role INTO v_prev FROM public.chat_room_members m WHERE m.room_id = p_room_id AND m.user_id = p_user_id FOR UPDATE;
  IF v_prev IS NOT DISTINCT FROM p_role THEN
    RETURN jsonb_build_object('room_id', p_room_id, 'user_id', p_user_id, 'role', p_role, 'previous_role', v_prev, 'changed', false);
  END IF;
  INSERT INTO public.chat_room_members (room_id, user_id, role) VALUES (p_room_id, p_user_id, p_role)
  ON CONFLICT ON CONSTRAINT chat_room_members_pkey DO UPDATE SET role = EXCLUDED.role;
  INSERT INTO public.moderation_actions (admin_id, action, target_type, target_id, target_owner_id, note, metadata)
  VALUES (v_admin, 'room_role', 'profile', p_user_id, p_user_id, v_note,
          jsonb_build_object('room_id', p_room_id, 'previous_role', v_prev, 'role', p_role));
  RETURN jsonb_build_object('room_id', p_room_id, 'user_id', p_user_id, 'role', p_role, 'previous_role', v_prev, 'changed', true);
END;
$$;

-- ── 5. A collector's own restrictions ───────────────────────────────────
-- Only the caller's own active mutes and bans, and only kind, room and dates.
-- Nothing while the feature is not launched.
CREATE FUNCTION public.my_chat_room_restrictions(p_room_id uuid DEFAULT NULL)
RETURNS TABLE (room_id uuid, kind text, since timestamptz, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.chat_require_active_caller();
BEGIN
  IF NOT private.chat_rooms_enabled() THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT s.room_id, s.kind, s.created_at, s.expires_at
    FROM public.chat_room_sanctions s
   WHERE s.user_id = v_uid AND s.lifted_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now())
     AND (p_room_id IS NULL OR s.room_id = p_room_id)
   ORDER BY s.created_at, s.id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_chat_room_sanction(uuid, uuid, text, text, timestamptz, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_lift_chat_room_sanction(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_chat_room_role(uuid, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_chat_room_restrictions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_chat_room_sanction(uuid, uuid, text, text, timestamptz, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_lift_chat_room_sanction(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_chat_room_role(uuid, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_chat_room_restrictions(uuid) TO authenticated;
