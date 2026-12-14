-- CR3.1: CacheBooth chat rooms — author moderation status and client-nonce
-- privacy (Community Expansion, LOCAL).
--
-- 1. client_nonce is no longer readable through the table. Signed-in callers
--    keep column-level SELECT on every other column they already read (RLS,
--    the moderation and block read guards are unchanged); client_nonce and
--    deleted_by are withdrawn. The service role (account export) is unchanged.
-- 2. list_chat_room_messages gains two caller-only columns, filled only on the
--    caller's OWN messages and NULL on everyone else's:
--      my_client_nonce      the nonce the caller sent it with, so a client can
--                           match a history row to a send still in flight
--                           deterministically (by nonce, then by server id);
--      my_moderation_state  'hidden' or 'removed' while an active moderation
--                           restriction hides it from everyone else (the same
--                           rule and data as public.my_moderation_status:
--                           state only, never the reason, report, reporter or
--                           administrator). A restore lifts it, so it is NULL
--                           again.
--    The function stays SECURITY INVOKER (every CR2A policy still applies);
--    the two columns come from a SECURITY DEFINER helper that only ever
--    answers for auth.uid()'s own messages.
-- 3. find_my_chat_room_message(room, nonce): a lost-response lookup for the
--    caller's own message only (replacing the client's direct table read of
--    client_nonce). Same row shape as the list, plus is_deleted. Room access
--    and account checks as for sending.
--
-- send_chat_room_message, delete_my_chat_room_message, reporting, evidence and
-- restoration are unchanged.

-- ── 1. Column privileges ──────────────────────────────────────────────────
REVOKE SELECT ON public.chat_room_messages FROM authenticated;
GRANT SELECT (id, room_id, sender_id, body, created_at, deleted_at) ON public.chat_room_messages TO authenticated;

-- ── 2. The caller's own message metadata ──────────────────────────────────
CREATE FUNCTION private.chat_own_message_meta(p_ids uuid[])
RETURNS TABLE (message_id uuid, client_nonce uuid, moderation_state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.client_nonce, mc.state
    FROM public.chat_room_messages m
    LEFT JOIN public.moderated_content mc
      ON mc.target_type = 'room_message' AND mc.target_id = m.id
     AND mc.owner_id = m.sender_id AND mc.lifted_at IS NULL
   WHERE auth.uid() IS NOT NULL
     AND m.sender_id = auth.uid()
     AND m.id = ANY (p_ids);
$$;
REVOKE ALL ON FUNCTION private.chat_own_message_meta(uuid[]) FROM PUBLIC, anon;
-- Needed by the SECURITY INVOKER list; it only ever describes the caller's own rows.
GRANT EXECUTE ON FUNCTION private.chat_own_message_meta(uuid[]) TO authenticated;

-- ── 3. List (return shape extended) ───────────────────────────────────────
DROP FUNCTION public.list_chat_room_messages(uuid, timestamptz, uuid, integer);
CREATE FUNCTION public.list_chat_room_messages(
  p_room_id uuid,
  p_before_created_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50)
RETURNS TABLE (
  id uuid, room_id uuid, sender_id uuid, body text, created_at timestamptz,
  sender_username text, sender_display_name text, sender_avatar_url text, sender_badge text,
  my_client_nonce uuid, my_moderation_state text)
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
  WITH page AS (
    SELECT m.id AS mid, m.room_id AS mroom, m.sender_id AS msender, m.body AS mbody, m.created_at AS mcreated
      FROM public.chat_room_messages m
     WHERE m.room_id = p_room_id
       AND m.deleted_at IS NULL
       AND (p_before_created_at IS NULL OR (m.created_at, m.id) < (p_before_created_at, p_before_id))
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT COALESCE(p_limit, 50))
  SELECT pg.mid, pg.mroom, pg.msender, pg.mbody, pg.mcreated,
         p.username, p.display_name, p.avatar_url, s.badge,
         own.client_nonce, own.moderation_state
    FROM page pg
    LEFT JOIN public.profiles p ON p.id = pg.msender
    LEFT JOIN private.chat_room_staff_badges(p_room_id) s ON s.user_id = pg.msender
    LEFT JOIN private.chat_own_message_meta(ARRAY(SELECT pg2.mid FROM page pg2)) own ON own.message_id = pg.mid
   ORDER BY pg.mcreated DESC, pg.mid DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.list_chat_room_messages(uuid, timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_chat_room_messages(uuid, timestamptz, uuid, integer) TO authenticated;

-- ── 4. Lost-response lookup (own messages only) ───────────────────────────
CREATE FUNCTION public.find_my_chat_room_message(p_room_id uuid, p_client_nonce uuid)
RETURNS TABLE (
  id uuid, room_id uuid, sender_id uuid, body text, created_at timestamptz,
  sender_username text, sender_display_name text, sender_avatar_url text, sender_badge text,
  my_client_nonce uuid, my_moderation_state text, is_deleted boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := private.chat_require_active_caller();
  IF p_room_id IS NULL OR p_client_nonce IS NULL THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023', HINT = 'A room and a client nonce are required.';
  END IF;
  IF NOT private.can_read_chat_room(p_room_id) THEN
    RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT m.id, m.room_id, m.sender_id, m.body, m.created_at,
         p.username, p.display_name, p.avatar_url,
         CASE mb.role WHEN 'owner' THEN 'admin' WHEN 'moderator' THEN 'moderator' END,
         m.client_nonce, mc.state, m.deleted_at IS NOT NULL
    FROM public.chat_room_messages m
    LEFT JOIN public.profiles p ON p.id = m.sender_id
    LEFT JOIN public.chat_room_members mb ON mb.room_id = m.room_id AND mb.user_id = m.sender_id
    LEFT JOIN public.moderated_content mc
      ON mc.target_type = 'room_message' AND mc.target_id = m.id
     AND mc.owner_id = m.sender_id AND mc.lifted_at IS NULL
   WHERE m.sender_id = v_uid AND m.room_id = p_room_id AND m.client_nonce = p_client_nonce;
END;
$$;
REVOKE ALL ON FUNCTION public.find_my_chat_room_message(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_my_chat_room_message(uuid, uuid) TO authenticated;
