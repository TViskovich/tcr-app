-- CR2B: CacheBooth chat rooms — message RPCs (Community Expansion, LOCAL).
--
--   public.send_chat_room_message(room, body, client_nonce)   SECURITY DEFINER
--   public.list_chat_room_messages(room, before_created_at, before_id, limit)
--                                                             SECURITY INVOKER
--   public.delete_my_chat_room_message(message)               SECURITY DEFINER
--
-- Send and list return the same row shape:
--   id, room_id, sender_id, body, created_at,
--   sender_username, sender_display_name, sender_avatar_url, sender_badge
-- sender_badge is 'admin' (room owner), 'moderator' (room moderator) or NULL.
-- It comes only from the explicit room role in public.chat_room_members, never
-- from global admin status (D2).
--
-- Sending, in order:
--   1. signed in; room and nonce given;
--   2. account restrictions (suspended, pending deletion, policy
--      acknowledgment outstanding), with the shared write guard's error codes;
--   3. the room is readable (launch gate, status, listing, membership, ban),
--      or the call is refused with chat_room_unavailable;
--   4. per-user transaction lock, serializing all of a collector's sends;
--   5. retry: an existing message with the same (sender, room, nonce) is
--      returned unchanged if the body is identical, and refused as
--      chat_nonce_conflict if it differs or was deleted. A retry inserts
--      nothing, so it never consumes rate-limit capacity. The lookup is scoped
--      to the room, so a nonce reused in another room never matches;
--   6. the body: 1–2000 characters with visible content;
--   7. sending rights: active (not read-only) room, no mute;
--   8. rate limits (D6) across all rooms: 8 per rolling 30 s and 120 per
--      rolling hour, counting deleted messages too (ERRCODE 54000, rate_limited);
--   9. slow mode (room setting, off by default; 54000, slow_mode);
--  10. ordinary membership in an open room (never a role change);
--  11. the insert. sender_id is auth.uid(); created_at is stamped by the
--      CR2A integrity trigger.
--
-- Author deletion leaves a tombstone: the body is cleared and the row kept, so
-- deleted messages still count towards rate limits. Report evidence is a
-- snapshot in public.content_reports taken when a report is filed, so it does
-- not depend on the message body. Room-message reporting (CR2C) must keep it
-- that way. Legal holds apply to reports, accounts, quarantine copies and
-- profile fields, not to individual messages. Everything stays behind the
-- launch gate (private.chat_rooms_config), which remains off.

-- ── 1. Room staff badges ──────────────────────────────────────────────────
-- Badges of a room the caller can read. Members cannot read each other's
-- membership rows, so this is SECURITY DEFINER. It reveals only owner and
-- moderator roles, and only for rooms the caller can read; those are shown on
-- messages anyway.
CREATE FUNCTION private.chat_room_staff_badges(p_room_id uuid)
RETURNS TABLE (user_id uuid, badge text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.user_id, CASE m.role WHEN 'owner' THEN 'admin' ELSE 'moderator' END
    FROM public.chat_room_members m
   WHERE m.room_id = p_room_id
     AND m.role IN ('owner', 'moderator')
     AND private.can_read_chat_room(p_room_id);
$$;
REVOKE ALL ON FUNCTION private.chat_room_staff_badges(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.chat_room_staff_badges(uuid) TO authenticated;

-- Shared refusal for a collector the write guard would refuse. Same messages
-- and codes as private.guard_account_write.
CREATE FUNCTION private.chat_require_active_caller()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF private.account_is_hidden(v_uid) THEN
    IF private.account_is_suspended(v_uid)
       AND NOT EXISTS (SELECT 1 FROM public.account_lifecycle l WHERE l.user_id = v_uid) THEN
      RAISE EXCEPTION 'account_suspended' USING ERRCODE = '42501', HINT = 'This account is suspended.';
    END IF;
    RAISE EXCEPTION 'account_inactive' USING ERRCODE = '42501', HINT = 'This account is scheduled for deletion.';
  END IF;
  IF private.caller_policy_pending() THEN
    RAISE EXCEPTION 'policy_acknowledgment_required' USING ERRCODE = '42501',
      HINT = 'Accept the current CacheCase policies to continue.';
  END IF;
  RETURN v_uid;
END;
$$;
REVOKE ALL ON FUNCTION private.chat_require_active_caller() FROM PUBLIC, anon, authenticated;

-- ── 2. Send ───────────────────────────────────────────────────────────────
CREATE FUNCTION public.send_chat_room_message(p_room_id uuid, p_body text, p_client_nonce uuid)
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

-- ── 3. List ───────────────────────────────────────────────────────────────
-- Runs as the caller: every CR2A policy applies (gate, access, bans, blocks,
-- hidden authors, tombstones). Newest first. The cursor is the last row's
-- (created_at, id); rows with identical timestamps are ordered by id, so pages
-- never overlap or skip.
CREATE FUNCTION public.list_chat_room_messages(
  p_room_id uuid,
  p_before_created_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid, room_id uuid, sender_id uuid, body text, created_at timestamptz,
  sender_username text, sender_display_name text, sender_avatar_url text, sender_badge text)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_room_id IS NULL OR (p_before_created_at IS NULL) <> (p_before_id IS NULL) THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023',
      HINT = 'Give a room, and both or neither of the cursor fields.';
  END IF;
  IF p_limit IS NOT NULL AND (p_limit < 1 OR p_limit > 100) THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023', HINT = 'Page size must be between 1 and 100.';
  END IF;
  IF NOT private.can_read_chat_room(p_room_id) THEN
    RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT m.id, m.room_id, m.sender_id, m.body, m.created_at,
         p.username, p.display_name, p.avatar_url, s.badge
    FROM public.chat_room_messages m
    LEFT JOIN public.profiles p ON p.id = m.sender_id
    LEFT JOIN private.chat_room_staff_badges(p_room_id) s ON s.user_id = m.sender_id
   WHERE m.room_id = p_room_id
     AND m.deleted_at IS NULL
     AND (p_before_created_at IS NULL OR (m.created_at, m.id) < (p_before_created_at, p_before_id))
   ORDER BY m.created_at DESC, m.id DESC
   LIMIT COALESCE(p_limit, 50);
END;
$$;

-- ── 4. Author deletion ────────────────────────────────────────────────────
-- Only the author, and only while the feature is launched. Someone else's
-- message and a missing one give the same answer. Deleting twice is harmless.
-- A banned author may still delete their own messages.
CREATE FUNCTION public.delete_my_chat_room_message(p_message_id uuid)
RETURNS TABLE (id uuid, deleted_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_msg public.chat_room_messages%ROWTYPE;
BEGIN
  v_uid := private.chat_require_active_caller();
  IF NOT private.chat_rooms_enabled() THEN
    RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_msg FROM public.chat_room_messages m WHERE m.id = p_message_id FOR UPDATE;
  IF NOT FOUND OR v_msg.sender_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'chat_message_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_msg.deleted_at IS NULL THEN
    UPDATE public.chat_room_messages m
       SET deleted_at = now(), deleted_by = v_uid, body = NULL
     WHERE m.id = p_message_id
    RETURNING m.deleted_at INTO v_msg.deleted_at;
  END IF;
  RETURN QUERY SELECT v_msg.id, v_msg.deleted_at;
END;
$$;

-- ── 5. Grants ─────────────────────────────────────────────────────────────
-- Functions in public are executable by anon and authenticated by default;
-- signed-in collectors only.
REVOKE ALL ON FUNCTION public.send_chat_room_message(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_chat_room_messages(uuid, timestamptz, uuid, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_my_chat_room_message(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_chat_room_message(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_chat_room_messages(uuid, timestamptz, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_my_chat_room_message(uuid) TO authenticated;
