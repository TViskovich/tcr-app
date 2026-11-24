-- ============================================================================
-- Group messaging — M2.1: database foundation, rebuilt on the current schema.
--
-- Replaces the parked on-hold/group-messaging/migrations/
-- 20261101130000_add_group_conversations.sql (never applied anywhere), which
-- predates account lifecycle, suspension, blocking, reporting and content
-- moderation. Same client contract (columns, function names, error tokens)
-- as lib/group-chat.ts expects.
--
-- Groups extend the existing direct-message tables; there is no second
-- messaging system:
--   conversations             + kind ('direct' | 'group', default 'direct'),
--                               name (groups only), created_by
--   conversation_participants + role ('admin' | 'member'), joined_at, added_by
--   private.conversation_group_departures — voluntary leaves (anti-abuse)
--   private.group_messaging_config — server-side switch, OFF by default
--
-- Every existing conversation becomes kind 'direct' and keeps its current
-- rules exactly: whole-conversation hiding when a participant is hidden,
-- history readable after a block but no new messages, read-only after an
-- account is deleted.
--
-- Group rules (decided for M2.1):
--   * Membership changes ONLY through SECURITY DEFINER functions that take the
--     caller from auth.uid() and lock the conversation row. Clients can't
--     write conversations or membership; their only write on
--     conversation_participants is their own last_read_at / hidden_at.
--   * Visibility window: a member reads group messages (and photos) created
--     at or after their own joined_at. Re-adding someone resets joined_at.
--     Removed / departed members lose the conversation entirely.
--   * Blocking — prevent + hide: nobody can be added to (or create) a group
--     with someone they have a block with, in either direction, including
--     the existing members. If two members block each other later, both stay
--     and can post, but each one's messages and photos are hidden from the
--     other (same two-way rule as user_block_read_guard elsewhere); message
--     notifications between them are already suppressed by
--     private.suppress_blocked_notification.
--   * Hidden accounts (pending deletion or suspended) — hide just that member:
--     the group stays live for everyone else; the hidden member's messages,
--     photos and participant row are hidden. The hidden member can neither
--     read nor write (existing account_lifecycle_read_guard / account_write_
--     guard). The DM whole-conversation rule is now scoped to kind 'direct'.
--   * Group creation and adding members are refused with
--     group_messaging_disabled until private.group_messaging_config.enabled
--     is switched on (service-side only). Leaving, removal, rename, roles and
--     reading keep working so a group can always be exited.
--
-- Also:
--   * SF-1 (docs/security-follow-ups.md) closed: every messaging policy is
--     caller-scoped (private.is_my_conversation); the two-argument
--     public.is_conversation_participant is no longer executable by clients.
--   * messages.created_at is stamped by the server for client inserts (it now
--     drives the visibility window, ordering and last_message_at).
--   * private.file_content_report: a group message is reportable only by a
--     member who can see it under the window rule.
--   * Admin continuity (M2.1.1): only an ELIGIBLE member (not pending
--     deletion, not suspended) can hold or exercise admin. When an admin
--     becomes hidden they are demoted at once (and stay a member after any
--     restoration); when a group has no eligible admin, the longest-standing
--     eligible member succeeds (eagerly on suspension / deletion request /
--     departure, and lazily on their first admin action as a backstop).
--   * Visibility metadata (M2.1.1): nothing a member can read reveals a
--     message they may not see. In groups conversations.last_message_at no
--     longer moves, a hidden-from-you message never un-hides your inbox row,
--     and other members' rows (read cursors, inbox-hide flags) are readable
--     only through public.get_group_members, which clamps read positions to
--     messages the caller can see. public.get_my_conversation_activity gives
--     each member their own visible last-message time and unread count.
--   * Membership periods (M2.1.1): a membership row exists only while the
--     person is a member; joined_at is stamped with clock_timestamp() under
--     the group row lock, and every group message insert takes a share lock
--     on the same row, so a message is either committed before someone joins
--     (dated before joined_at, never visible to them) or inserted after.
--   * A group whose last member goes (leaving or account deletion) is
--     deleted with its messages.
-- ============================================================================

-- ── 1. Columns ──────────────────────────────────────────────────────────────
ALTER TABLE public.conversations
  ADD COLUMN kind text NOT NULL DEFAULT 'direct',
  ADD COLUMN name text,
  ADD COLUMN created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_kind_check CHECK (kind IN ('direct', 'group'));
-- A name only on a group; trimmed, 1–50 characters.
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_name_check CHECK (
    name IS NULL
    OR (kind = 'group' AND name = btrim(name) AND char_length(name) BETWEEN 1 AND 50)
  );

-- The group-creation rate limit's lookup.
CREATE INDEX conversations_group_created_by_idx
  ON public.conversations (created_by, created_at)
  WHERE kind = 'group';

ALTER TABLE public.conversation_participants
  ADD COLUMN role text NOT NULL DEFAULT 'member',
  ADD COLUMN joined_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN added_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.conversation_participants
  ADD CONSTRAINT conversation_participants_role_check CHECK (role IN ('admin', 'member'));

-- Existing (direct) participants joined when their conversation began.
-- (joined_at is not used for direct conversations' visibility.)
UPDATE public.conversation_participants cp
SET joined_at = c.created_at
FROM public.conversations c
WHERE c.id = cp.conversation_id
  AND cp.joined_at > c.created_at;

-- ── 2. Server-side switch (OFF) ────────────────────────────────────────────
-- Same shape as private.item_image_cleanup_config. lib/beta-features.ts is
-- not a security boundary; this is. Turning groups on is a deliberate,
-- service-side UPDATE — nothing in this migration does it.
CREATE TABLE private.group_messaging_config (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled    boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_by text NOT NULL DEFAULT current_user
);
INSERT INTO private.group_messaging_config (id, enabled) VALUES (true, false);
ALTER TABLE private.group_messaging_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.group_messaging_config FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.group_messaging_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT COALESCE((SELECT c.enabled FROM private.group_messaging_config c WHERE c.id), false); $$;
REVOKE ALL ON FUNCTION private.group_messaging_enabled() FROM PUBLIC, anon, authenticated;

-- ── 3. Anti-abuse: voluntary departures ────────────────────────────────────
-- One row per (group, user) who LEFT it themselves (admin removal is not
-- recorded). Read by private._validate_group_additions:
--   * a group can never re-add someone who left it;
--   * whoever had added a person can't add them to ANY group for 7 days
--     after they leave (stops "leave, get re-added to a new group" loops).
-- Server-only, so in the private schema: not exposed through PostgREST, no
-- client privileges, RLS on with no policies.
CREATE TABLE private.conversation_group_departures (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  added_by        uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  left_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX conversation_group_departures_cooldown_idx
  ON private.conversation_group_departures (user_id, added_by, left_at);
ALTER TABLE private.conversation_group_departures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.conversation_group_departures FROM PUBLIC, anon, authenticated, service_role;

-- ── 4. Caller-scoped helpers for policies ─────────────────────────────────
-- All in the private schema (not exposed through PostgREST), SECURITY
-- DEFINER so policies on conversation_participants can use them without
-- recursing into their own RLS, and scoped to auth.uid() — none takes the
-- user to check as an argument.

-- Is the CALLER a participant of this conversation?
CREATE FUNCTION private.is_my_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = (SELECT auth.uid())
  );
$$;

CREATE FUNCTION private.conversation_is_group(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = p_conversation_id AND c.kind = 'group');
$$;

-- May the CALLER read a message with this conversation / sender / time?
--   direct: any participant (unchanged; the restrictive lifecycle and
--           moderation guards still apply on top).
--   group:  a current member, the message is from their own window
--           (created_at >= joined_at), its sender is not a hidden account,
--           and there is no block between the caller and the sender.
CREATE FUNCTION private.can_read_message(p_conversation_id uuid, p_sender_id uuid, p_created_at timestamptz)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants cp
    JOIN public.conversations c ON c.id = cp.conversation_id
    WHERE cp.conversation_id = p_conversation_id
      AND cp.user_id = (SELECT auth.uid())
      AND (
        c.kind = 'direct'
        OR (
          p_created_at >= cp.joined_at
          AND NOT private.account_is_hidden(p_sender_id)
          AND NOT private.users_blocked(cp.user_id, p_sender_id)
        )
      )
  );
$$;

-- May the CALLER read this dm-attachments object (<conversation>/<message>/
-- image.jpg)? Direct: any participant (unchanged). Group: only through a
-- message row that references exactly this object and passes
-- private.can_read_message (plus the uploader's own not-yet-sent upload).
-- Malformed names answer false instead of failing a uuid cast.
CREATE FUNCTION private.can_read_dm_attachment(p_name text, p_owner uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uuid  constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_parts text[] := string_to_array(p_name, '/');
  v_conv  uuid;
  v_msg   uuid;
  v_kind  text;
BEGIN
  IF v_parts[1] IS NULL OR v_parts[1] !~ v_uuid THEN
    RETURN false;
  END IF;
  v_conv := v_parts[1]::uuid;

  SELECT c.kind INTO v_kind
  FROM public.conversation_participants cp
  JOIN public.conversations c ON c.id = cp.conversation_id
  WHERE cp.conversation_id = v_conv AND cp.user_id = (SELECT auth.uid());
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF v_kind = 'direct' THEN
    RETURN true;
  END IF;

  IF v_parts[2] IS NULL OR v_parts[2] !~ v_uuid THEN
    RETURN false;
  END IF;
  v_msg := v_parts[2]::uuid;
  -- The uploader's own photo before its message row exists (the app uploads,
  -- then sends). Once sent, it follows the message's visibility like any
  -- other — so a re-added member doesn't regain photos from an earlier period.
  IF p_owner = (SELECT auth.uid()) AND NOT EXISTS (SELECT 1 FROM public.messages m WHERE m.id = v_msg) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.id = v_msg
      AND m.conversation_id = v_conv
      AND m.attachment_storage_path = p_name
      AND m.sender_id = p_owner
      AND private.can_read_message(m.conversation_id, m.sender_id, m.created_at)
  );
END;
$$;

REVOKE ALL ON FUNCTION private.is_my_conversation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.conversation_is_group(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_message(uuid, uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_dm_attachment(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_my_conversation(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.conversation_is_group(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_read_message(uuid, uuid, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.can_read_dm_attachment(text, uuid) TO authenticated, service_role;

-- ── 5. DM lifecycle rules: direct conversations only ──────────────────────
-- "A conversation with a hidden participant is hidden" stays exactly as it
-- is for direct conversations (20261104120000 / 20261122120000). Groups
-- instead hide only the hidden member (sections 4 and 6), so one member
-- deactivating or being suspended can't take a group offline.
CREATE OR REPLACE FUNCTION private.hidden_conversation_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(array_agg(DISTINCT p.conversation_id), '{}')
  FROM public.conversation_participants p
  JOIN public.conversations c ON c.id = p.conversation_id AND c.kind = 'direct' -- 20261205120000
  WHERE p.user_id = ANY (private.hidden_account_ids()); -- 20261122120000: lifecycle or suspension
$function$;

CREATE OR REPLACE FUNCTION private.conversation_has_hidden_participant(p_conversation_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants p
    JOIN public.conversations c ON c.id = p.conversation_id AND c.kind = 'direct' -- 20261205120000
    WHERE p.conversation_id = p_conversation_id
      AND private.account_is_hidden(p.user_id) -- 20261122120000: lifecycle or suspension
  );
$function$;

-- ── 6. Policies ─────────────────────────────────────────────────────────────
-- Same rules as before for direct conversations, now caller-scoped and
-- signed-in only (signed-out clients have no table privileges at all; section 7).
-- The restrictive account_lifecycle_*, moderation_* guards are untouched.
DROP POLICY "conversations_select" ON public.conversations;
CREATE POLICY "conversations_select" ON public.conversations
  FOR SELECT TO authenticated
  USING (private.is_my_conversation(id));

-- Conversations are written only by the server (functions / triggers).
DROP POLICY "conversations_update" ON public.conversations;

DROP POLICY "participants_select" ON public.conversation_participants;
CREATE POLICY "participants_select" ON public.conversation_participants
  FOR SELECT TO authenticated
  USING (private.is_my_conversation(conversation_id));

-- Groups: through the table a member reads only their OWN membership row.
-- Other members' rows carry last_read_at (the time of the last message THEY
-- saw — possibly one hidden from the viewer by a block, a suspension or the
-- join window) and hidden_at (their private inbox action). The roster comes
-- from public.get_group_members instead (section 14), which leaves out hidden
-- accounts and clamps read positions to messages the caller can see. Direct
-- conversations are unchanged: both rows stay visible.
CREATE POLICY "group_member_row_guard" ON public.conversation_participants
  AS RESTRICTIVE FOR SELECT
  USING (user_id = (SELECT auth.uid()) OR NOT private.conversation_is_group(conversation_id));

DROP POLICY "messages_select" ON public.messages;
CREATE POLICY "messages_select" ON public.messages
  FOR SELECT TO authenticated
  USING (private.can_read_message(conversation_id, sender_id, created_at));

DROP POLICY "messages_insert" ON public.messages;
CREATE POLICY "messages_insert" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (sender_id = (SELECT auth.uid()) AND private.is_my_conversation(conversation_id));

DROP POLICY "dm_attachments_select_participant" ON storage.objects;
CREATE POLICY "dm_attachments_select_participant" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'dm-attachments'
    AND private.can_read_dm_attachment(name, owner)
  );

DROP POLICY "dm_attachments_insert_participant" ON storage.objects;
CREATE POLICY "dm_attachments_insert_participant" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'dm-attachments'
    AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/image\.jpg$'
    AND private.is_my_conversation(((storage.foldername(name))[1])::uuid)
  );

-- SF-1: no policy uses it any more; server-side code (file_content_report,
-- SECURITY DEFINER) still may.
REVOKE EXECUTE ON FUNCTION public.is_conversation_participant(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(uuid, uuid) TO service_role;

-- ── 7. Client write privileges ────────────────────────────────────────────
-- Signed-out clients get nothing on the three messaging tables (a 42501
-- denial, as before: the old policies failed closed on
-- is_conversation_participant). Signed-in reads stay governed by RLS. The
-- only client write left on conversations / participants is a participant's
-- own read marker / inbox-hide flag (the participants_update_own policies
-- already limit that to their own row); role, joined_at, added_by and
-- conversation_id are no longer writable.
REVOKE ALL ON TABLE public.conversations FROM anon;
REVOKE ALL ON TABLE public.conversation_participants FROM anon;
REVOKE ALL ON TABLE public.messages FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.conversations FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.conversation_participants FROM authenticated;
GRANT UPDATE (last_read_at, hidden_at) ON TABLE public.conversation_participants TO authenticated;

-- Messages are insert-only for signed-in clients (there were never update
-- or delete policies; the privileges go too).
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.messages FROM authenticated;

-- ── 8. Message times and membership ordering ─────────────────────────────
-- A group message insert first takes a SHARE lock on its conversation row.
-- Membership changes hold FOR UPDATE on that row (private._lock_group_for_
-- caller) and stamp joined_at with clock_timestamp(), so the two serialize:
-- a message is either committed before a member joins (and dated before
-- their joined_at) or inserted after. Trigger names fire alphabetically:
-- messages_group_lock runs before messages_stamp_created_at.
CREATE FUNCTION private.lock_group_for_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.conversations c
  WHERE c.id = NEW.conversation_id AND c.kind = 'group'
  FOR SHARE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.lock_group_for_message() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER messages_group_lock
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION private.lock_group_for_message();

-- A client insert always gets the server's time. In a group: the moment of
-- the insert (clock_timestamp, after the lock above), so it orders against
-- joined_at. In a direct conversation: now() — the transaction start, the
-- same value the column default has always given DMs (unchanged DM
-- behaviour; scripts/integration/user-blocking.ts relies on it). Trusted
-- server-side roles (service_role, migrations, seeding) keep what they set.
CREATE FUNCTION public.stamp_message_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.created_at := CASE WHEN private.conversation_is_group(NEW.conversation_id) THEN clock_timestamp() ELSE now() END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.stamp_message_created_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER messages_stamp_created_at
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.stamp_message_created_at();

-- conversations.last_message_at is one value every member can read, so in a
-- group it would move for messages some members may not see. It now moves
-- for direct conversations only (unchanged for them); a group keeps its
-- creation time there, and members get their own visible last-message time
-- from public.get_my_conversation_activity.
CREATE OR REPLACE FUNCTION public.bump_conversation_last_message_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- GREATEST: never moves backward under out-of-order commits (20260818120000).
  UPDATE public.conversations
  SET last_message_at = GREATEST(last_message_at, NEW.created_at)
  WHERE id = NEW.conversation_id
    AND kind = 'direct'; -- 20261205120000
  RETURN NEW;
END;
$function$;

-- A new message brings a swipe-hidden conversation back to the inbox. In a
-- group only for members who can see that message (joined before it, no
-- block with its sender) — otherwise the reappearing row would announce it.
-- Direct conversations: unchanged.
CREATE OR REPLACE FUNCTION public.unhide_conversation_on_new_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF private.conversation_is_group(NEW.conversation_id) THEN -- 20261205120000
    UPDATE public.conversation_participants cp
    SET hidden_at = NULL
    WHERE cp.conversation_id = NEW.conversation_id
      AND cp.hidden_at IS NOT NULL
      AND cp.joined_at <= NEW.created_at
      AND NOT private.users_blocked(cp.user_id, NEW.sender_id);
    RETURN NEW;
  END IF;
  UPDATE public.conversation_participants
  SET hidden_at = NULL
  WHERE conversation_id = NEW.conversation_id
    AND hidden_at IS NOT NULL;
  RETURN NEW;
END;
$function$;

-- ── 9. Message insert guards: DM-only conversation rules ─────────────────
-- Both functions are the current definitions (20261113120000 and
-- 20261104120000) with one change each: their 'conversation' branch — "any
-- other participant is hidden / blocked ⇒ refuse the message" — applies to
-- direct conversations only. In a group that rule would let anyone silence
-- a member everywhere by blocking them (or by deactivating); groups use the
-- read-side hiding in section 4 instead, and adding blocked / hidden people
-- is refused in private._validate_group_additions. All other kinds are
-- unchanged.
CREATE OR REPLACE FUNCTION private.reject_blocked_interaction()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_actor  uuid := auth.uid();
  v_kind   text := split_part(TG_ARGV[0], ':', 1);
  v_column text := split_part(TG_ARGV[0], ':', 2);
  v_error  text := COALESCE(NULLIF(TG_ARGV[1], ''), 'account_unavailable');
  v_code   text := CASE WHEN TG_NARGS >= 3 AND TG_ARGV[2] <> '' THEN TG_ARGV[2] ELSE '42501' END;
  v_new    jsonb := to_jsonb(NEW);
  v_value  uuid;
  v_target uuid;
  v_other  uuid;
BEGIN
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_kind = 'conversation' THEN
    IF private.conversation_is_group((v_new ->> 'conversation_id')::uuid) THEN -- 20261205120000
      RETURN NEW;
    END IF;
    FOR v_other IN
      SELECT p.user_id FROM public.conversation_participants p
      WHERE p.conversation_id = (v_new ->> 'conversation_id')::uuid AND p.user_id <> v_actor
    LOOP
      PERFORM pg_advisory_xact_lock_shared(private.user_block_pair_key(v_actor, v_other));
      IF private.users_blocked(v_actor, v_other) THEN
        RAISE EXCEPTION '%', v_error USING ERRCODE = v_code;
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  v_value := (v_new ->> v_column)::uuid;
  IF v_value IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_kind = 'user' THEN
    v_target := v_value;
  ELSIF v_kind = 'post' THEN
    SELECT p.user_id INTO v_target FROM public.posts p WHERE p.id = v_value;
  ELSIF v_kind = 'item' THEN
    SELECT ci.user_id INTO v_target FROM public.collection_items ci WHERE ci.id = v_value;
  ELSIF v_kind = 'folder' THEN
    SELECT f.user_id INTO v_target FROM public.folders f WHERE f.id = v_value;
  ELSE
    RAISE EXCEPTION 'reject_blocked_interaction: unknown kind %', TG_ARGV[0];
  END IF;

  IF v_target IS NULL OR v_target = v_actor THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock_shared(private.user_block_pair_key(v_actor, v_target));
  IF private.users_blocked(v_actor, v_target) THEN
    RAISE EXCEPTION '%', v_error USING ERRCODE = v_code;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.reject_hidden_interaction_target()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_kind   text := split_part(TG_ARGV[0], ':', 1);
  v_column text := split_part(TG_ARGV[0], ':', 2);
  v_error  text := COALESCE(NULLIF(TG_ARGV[1], ''), 'account_unavailable');
  v_value  uuid;
  v_target uuid;
  v_new    jsonb := to_jsonb(NEW);
BEGIN
  IF v_kind = 'conversation' THEN
    IF private.conversation_is_group((v_new ->> 'conversation_id')::uuid) THEN -- 20261205120000
      RETURN NEW;
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.conversation_participants p
      WHERE p.conversation_id = (v_new ->> 'conversation_id')::uuid
        AND p.user_id IS DISTINCT FROM (v_new ->> 'sender_id')::uuid
        AND private.account_is_hidden(p.user_id)
    ) THEN
      RAISE EXCEPTION '%', v_error USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  v_value := (v_new ->> v_column)::uuid;
  IF v_value IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_kind = 'user' THEN
    v_target := v_value;
  ELSIF v_kind = 'post' THEN
    SELECT p.user_id INTO v_target FROM public.posts p WHERE p.id = v_value;
  ELSIF v_kind = 'item' THEN
    SELECT ci.user_id INTO v_target FROM public.collection_items ci WHERE ci.id = v_value;
  ELSIF v_kind = 'folder' THEN
    SELECT f.user_id INTO v_target FROM public.folders f WHERE f.id = v_value;
  ELSE
    RAISE EXCEPTION 'reject_hidden_interaction_target: unknown kind %', TG_ARGV[0];
  END IF;

  IF private.account_is_hidden(v_target) THEN
    RAISE EXCEPTION '%', v_error USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- ── 10. Direct conversations: direct only ────────────────────────────────
-- The current definition (lifecycle + blocking checks, advisory-lock dedupe,
-- same errors) except that only a conversation of kind 'direct' is ever
-- returned — a group containing both users is never their DM — and a new one
-- records its creator.
CREATE OR REPLACE FUNCTION public.get_or_create_conversation(other_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  conv_id uuid;
  caller_id uuid;
  lock_key bigint;
BEGIN
  caller_id := auth.uid();

  IF caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF other_user_id IS NULL THEN
    RAISE EXCEPTION 'Recipient is required';
  END IF;

  IF caller_id = other_user_id THEN
    RAISE EXCEPTION 'Cannot create a conversation with yourself';
  END IF;

  -- Account lifecycle (20261104120000): neither side may be pending
  -- deletion — including when the conversation already exists.
  IF private.account_is_hidden(caller_id) THEN
    RAISE EXCEPTION 'account_inactive' USING ERRCODE = '42501';
  END IF;
  IF private.account_is_hidden(other_user_id) THEN
    RAISE EXCEPTION 'account_unavailable' USING ERRCODE = '42501';
  END IF;

  -- Collector blocking (20261112120000): no conversation with a collector
  -- either side has blocked — same neutral token as an unavailable account.
  IF private.users_blocked(caller_id, other_user_id) THEN
    RAISE EXCEPTION 'account_unavailable' USING ERRCODE = '42501';
  END IF;

  -- Order-independent per-pair lock (see 20260725130000): a concurrent call
  -- for the same pair waits, then finds the conversation this one created.
  lock_key := hashtextextended(
    LEAST(caller_id, other_user_id)::text || ':' || GREATEST(caller_id, other_user_id)::text,
    0
  );
  PERFORM pg_advisory_xact_lock(lock_key);

  SELECT cp1.conversation_id INTO conv_id
  FROM conversation_participants cp1
  JOIN conversation_participants cp2
    ON cp1.conversation_id = cp2.conversation_id
  JOIN conversations c
    ON c.id = cp1.conversation_id
  WHERE cp1.user_id = caller_id
    AND cp2.user_id = other_user_id
    AND c.kind = 'direct' -- 20261205120000
  LIMIT 1;

  IF conv_id IS NOT NULL THEN
    RETURN conv_id;
  END IF;

  INSERT INTO conversations (kind, created_by) VALUES ('direct', caller_id)
  RETURNING id INTO conv_id;

  INSERT INTO conversation_participants (conversation_id, user_id, added_by)
  VALUES
    (conv_id, caller_id, caller_id),
    (conv_id, other_user_id, caller_id);

  RETURN conv_id;
END;
$function$;

-- ── 11. Reporting: group messages under the window rule ─────────────────
-- The current definition (20261114120000) with one change in the 'message'
-- branch: a group message is visible to report only when the reporter is a
-- member and it falls in their window. A hidden sender is already refused
-- below (one neutral not_found). As for DMs, a block does NOT prevent
-- reporting.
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
      -- 20261205120000: in a group, only a message in the reporter's own
      -- window (created at or after they joined).
      IF private.conversation_is_group(v_row.conversation_id) THEN
        v_visible := EXISTS (SELECT 1 FROM public.conversation_participants cp
                             WHERE cp.conversation_id = v_row.conversation_id AND cp.user_id = v_reporter
                               AND v_row.created_at >= cp.joined_at);
      ELSE
        v_visible := public.is_conversation_participant(v_row.conversation_id, v_reporter)
          AND NOT COALESCE(v_row.conversation_id = ANY (private.hidden_conversation_ids()), false);
      END IF;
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
$function$;

-- ── 12. Admin continuity and empty groups ────────────────────────────────
-- Eligible = not hidden (no pending deletion, no active suspension). Only an
-- eligible member holds or exercises admin.

-- The caller's EFFECTIVE role in a group: 'admin' when they hold it, or when
-- the group has no eligible admin and they are its longest-standing eligible
-- member (joined_at, then user id); 'member' otherwise, and always while the
-- caller is hidden; NULL for a non-member or a non-group.
CREATE FUNCTION private._group_effective_role(p_user_id uuid, p_conversation_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  SELECT cp.role INTO v_role
  FROM public.conversation_participants cp
  JOIN public.conversations c ON c.id = cp.conversation_id AND c.kind = 'group'
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_user_id;
  IF v_role IS NULL THEN
    RETURN NULL;
  END IF;
  IF private.account_is_hidden(p_user_id) THEN
    RETURN 'member';
  END IF;
  IF v_role = 'admin' THEN
    RETURN 'admin';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.conversation_participants a
                 WHERE a.conversation_id = p_conversation_id AND a.role = 'admin'
                   AND NOT private.account_is_hidden(a.user_id))
     AND p_user_id = (SELECT s.user_id FROM public.conversation_participants s
                      WHERE s.conversation_id = p_conversation_id AND NOT private.account_is_hidden(s.user_id)
                      ORDER BY s.joined_at, s.user_id LIMIT 1) THEN
    RETURN 'admin';
  END IF;
  RETURN 'member';
END;
$$;
REVOKE ALL ON FUNCTION private._group_effective_role(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Makes the stored roles match the rule: hidden admins become members (they
-- do not get admin back when restored), and if no admin is left the
-- longest-standing eligible member becomes admin. With nobody eligible the
-- group has no admin until someone is (then the lazy path in
-- private._lock_group_for_caller applies). Idempotent.
CREATE FUNCTION private._repair_group_admins(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversation_participants cp
  SET role = 'member'
  WHERE cp.conversation_id = p_conversation_id AND cp.role = 'admin'
    AND private.account_is_hidden(cp.user_id);
  IF NOT EXISTS (SELECT 1 FROM public.conversation_participants cp
                 WHERE cp.conversation_id = p_conversation_id AND cp.role = 'admin') THEN
    UPDATE public.conversation_participants cp
    SET role = 'admin'
    WHERE (cp.conversation_id, cp.user_id) = (
      SELECT s.conversation_id, s.user_id
      FROM public.conversation_participants s
      WHERE s.conversation_id = p_conversation_id AND NOT private.account_is_hidden(s.user_id)
      ORDER BY s.joined_at, s.user_id
      LIMIT 1
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private._repair_group_admins(uuid) FROM PUBLIC, anon, authenticated;

-- Eager path: the moment an account becomes hidden (an active suspension, or
-- a deletion request), fix every group where it was an admin. Never blocks
-- the suspension / deletion itself: a failure here is logged and the lazy
-- path takes over.
CREATE FUNCTION private.group_admins_on_account_hidden()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_conv uuid;
BEGIN
  IF NEW.user_id IS NULL OR NOT private.account_is_hidden(NEW.user_id) THEN
    RETURN NULL;
  END IF;
  BEGIN
    FOR v_conv IN
      SELECT cp.conversation_id
      FROM public.conversation_participants cp
      JOIN public.conversations c ON c.id = cp.conversation_id AND c.kind = 'group'
      WHERE cp.user_id = NEW.user_id AND cp.role = 'admin'
      ORDER BY cp.conversation_id
      FOR UPDATE OF c
    LOOP
      PERFORM private._repair_group_admins(v_conv);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'group admin succession deferred for user %: %', NEW.user_id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.group_admins_on_account_hidden() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER group_admin_succession
  AFTER INSERT ON public.account_suspensions
  FOR EACH ROW
  EXECUTE FUNCTION private.group_admins_on_account_hidden();
CREATE TRIGGER group_admin_succession
  AFTER INSERT ON public.account_lifecycle
  FOR EACH ROW
  EXECUTE FUNCTION private.group_admins_on_account_hidden();

-- Whenever someone leaves a group by any path — leave_group,
-- remove_group_member, account deletion (ON DELETE CASCADE from auth.users)
-- or a service-side delete: if nobody is left the group is deleted (with its
-- messages, departures and notifications, ON DELETE CASCADE); otherwise, if
-- no eligible admin remains, succession runs. No-op for direct
-- conversations, and when the conversation itself is being deleted.
CREATE FUNCTION private.group_member_removed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.conversation_is_group(OLD.conversation_id) THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.conversation_participants cp WHERE cp.conversation_id = OLD.conversation_id) THEN
    DELETE FROM public.conversations c WHERE c.id = OLD.conversation_id;
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.conversation_participants cp
                 WHERE cp.conversation_id = OLD.conversation_id AND cp.role = 'admin'
                   AND NOT private.account_is_hidden(cp.user_id)) THEN
    PERFORM private._repair_group_admins(OLD.conversation_id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.group_member_removed() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER group_member_removed
  AFTER DELETE ON public.conversation_participants
  FOR EACH ROW
  EXECUTE FUNCTION private.group_member_removed();

-- ── 13. Group management ────────────────────────────────────────────────────
-- Errors use stable message tokens lib/group-chat.ts maps to copy:
--   not_authenticated, group_messaging_disabled, group_invalid_name,
--   group_invalid_member_count, group_duplicate_member,
--   group_member_not_found, group_member_unavailable, group_rate_limited,
--   group_full, not_group_member, not_group_admin, cannot_remove_self,
--   last_group_admin, group_invalid_role.
-- A caller who isn't a member gets not_group_member whether or not the group
-- exists. A hidden (pending-deletion / suspended) caller is refused up front
-- with the account_write_guard tokens (account_suspended / account_inactive),
-- and again by those statement triggers on every write.

-- Shared validation for a list of people to add: non-empty, no NULLs, no
-- duplicates, never the caller, every one an existing profile, and none of:
-- a hidden account; a block with the caller, with any current member, or
-- with anyone else being added; barred by the departure rules. All refusals
-- other than shape errors use the one neutral group_member_unavailable, so
-- nobody learns which rule (or whose block) applied. p_conversation_id is
-- NULL for a new group.
CREATE FUNCTION private._validate_group_additions(
  p_caller uuid,
  p_conversation_id uuid,
  p_member_ids uuid[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_a uuid;
  v_b uuid;
BEGIN
  IF p_member_ids IS NULL OR cardinality(p_member_ids) = 0 THEN
    RAISE EXCEPTION 'group_invalid_member_count' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_member_ids) AS m(id) WHERE m.id IS NULL) THEN
    RAISE EXCEPTION 'group_member_not_found' USING ERRCODE = '22023';
  END IF;
  IF cardinality(p_member_ids) <> (SELECT count(DISTINCT m.id) FROM unnest(p_member_ids) AS m(id))
     OR p_caller = ANY (p_member_ids) THEN
    RAISE EXCEPTION 'group_duplicate_member' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_member_ids) AS m(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = m.id)
  ) THEN
    RAISE EXCEPTION 'group_member_not_found' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (SELECT 1 FROM unnest(p_member_ids) AS m(id) WHERE private.account_is_hidden(m.id)) THEN
    RAISE EXCEPTION 'group_member_unavailable' USING ERRCODE = '42501';
  END IF;

  -- Blocks: every pair formed by the additions — with the caller, with each
  -- current member and with each other. Shared pair locks (as
  -- private.reject_blocked_interaction takes) so a block made concurrently
  -- can't slip between this check and the insert.
  FOR v_a, v_b IN
    SELECT n.id, o.id
    FROM unnest(p_member_ids) AS n(id)
    CROSS JOIN LATERAL (
      SELECT p_caller AS id
      UNION
      SELECT cp.user_id FROM public.conversation_participants cp
      WHERE p_conversation_id IS NOT NULL AND cp.conversation_id = p_conversation_id
      UNION
      SELECT x.id FROM unnest(p_member_ids) AS x(id) WHERE x.id < n.id
    ) o
    WHERE o.id <> n.id
  LOOP
    PERFORM pg_advisory_xact_lock_shared(private.user_block_pair_key(v_a, v_b));
    IF private.users_blocked(v_a, v_b) THEN
      RAISE EXCEPTION 'group_member_unavailable' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_member_ids) AS m(id)
    JOIN private.conversation_group_departures d ON d.user_id = m.id
    WHERE (p_conversation_id IS NOT NULL AND d.conversation_id = p_conversation_id)
       OR (d.added_by = p_caller AND d.left_at > now() - interval '7 days')
  ) THEN
    RAISE EXCEPTION 'group_member_unavailable' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private._validate_group_additions(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;

-- Locks a group's conversation row and returns the caller's EFFECTIVE role
-- in it (private._group_effective_role). When the caller is admin only by
-- succession (no eligible admin was left), the stored roles are repaired
-- first so the result is durable. Raises not_group_member when it isn't a
-- group or the caller isn't in it.
CREATE FUNCTION private._lock_group_for_caller(p_caller uuid, p_conversation_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  IF p_caller IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  -- Same tokens and precedence as private.guard_account_write.
  IF private.account_is_hidden(p_caller) THEN
    IF private.account_is_suspended(p_caller)
       AND NOT EXISTS (SELECT 1 FROM public.account_lifecycle l WHERE l.user_id = p_caller) THEN
      RAISE EXCEPTION 'account_suspended' USING ERRCODE = '42501', HINT = 'This account is suspended.';
    END IF;
    RAISE EXCEPTION 'account_inactive' USING ERRCODE = '42501', HINT = 'This account is scheduled for deletion.';
  END IF;
  PERFORM 1 FROM public.conversations c
  WHERE c.id = p_conversation_id AND c.kind = 'group'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_group_member' USING ERRCODE = '42501';
  END IF;
  v_role := private._group_effective_role(p_caller, p_conversation_id);
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'not_group_member' USING ERRCODE = '42501';
  END IF;
  IF v_role = 'admin' AND NOT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_caller AND cp.role = 'admin'
  ) THEN
    PERFORM private._repair_group_admins(p_conversation_id);
  END IF;
  RETURN v_role;
END;
$$;
REVOKE ALL ON FUNCTION private._lock_group_for_caller(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Creates a group of the caller (admin) plus 2–31 others (3–32 total), with
-- an optional name. At most 10 new groups per caller per 24 hours.
CREATE FUNCTION public.create_group_conversation(p_member_ids uuid[], p_name text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_name   text := NULLIF(btrim(p_name), '');
  v_id     uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT private.group_messaging_enabled() THEN
    RAISE EXCEPTION 'group_messaging_disabled' USING ERRCODE = '42501';
  END IF;
  IF v_name IS NOT NULL AND char_length(v_name) > 50 THEN
    RAISE EXCEPTION 'group_invalid_name' USING ERRCODE = '22023';
  END IF;
  IF p_member_ids IS NULL OR cardinality(p_member_ids) + 1 NOT BETWEEN 3 AND 32 THEN
    RAISE EXCEPTION 'group_invalid_member_count' USING ERRCODE = '22023';
  END IF;
  PERFORM private._validate_group_additions(v_caller, NULL, p_member_ids);

  -- Serialize one caller's creations so the rate limit can't be raced.
  PERFORM pg_advisory_xact_lock(hashtextextended('create_group_conversation:' || v_caller::text, 0));
  IF (
    SELECT count(*) FROM public.conversations c
    WHERE c.kind = 'group' AND c.created_by = v_caller AND c.created_at > now() - interval '24 hours'
  ) >= 10 THEN
    RAISE EXCEPTION 'group_rate_limited' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.conversations (kind, name, created_by)
  VALUES ('group', v_name, v_caller)
  RETURNING id INTO v_id;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role, added_by, joined_at)
  VALUES (v_id, v_caller, 'admin', v_caller, clock_timestamp());
  INSERT INTO public.conversation_participants (conversation_id, user_id, role, added_by, joined_at)
  SELECT v_id, m.id, 'member', v_caller, clock_timestamp() FROM unnest(p_member_ids) WITH ORDINALITY AS m(id, n) ORDER BY m.n;

  RETURN v_id;
END;
$$;

-- Admin only. Adds people (as members, joined now — a fresh membership
-- period, so nothing from before or from an earlier membership is visible)
-- up to 32 in total.
-- Returns how many were added.
CREATE FUNCTION public.add_group_members(p_conversation_id uuid, p_member_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_count  integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT private.group_messaging_enabled() THEN
    RAISE EXCEPTION 'group_messaging_disabled' USING ERRCODE = '42501';
  END IF;
  IF private._lock_group_for_caller(v_caller, p_conversation_id) <> 'admin' THEN
    RAISE EXCEPTION 'not_group_admin' USING ERRCODE = '42501';
  END IF;
  IF p_member_ids IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = ANY (p_member_ids)
  ) THEN
    RAISE EXCEPTION 'group_duplicate_member' USING ERRCODE = '22023';
  END IF;
  PERFORM private._validate_group_additions(v_caller, p_conversation_id, p_member_ids);

  SELECT count(*) INTO v_count FROM public.conversation_participants cp WHERE cp.conversation_id = p_conversation_id;
  IF v_count + cardinality(p_member_ids) > 32 THEN
    RAISE EXCEPTION 'group_full' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.conversation_participants (conversation_id, user_id, role, added_by, joined_at)
  SELECT p_conversation_id, m.id, 'member', v_caller, clock_timestamp()
  FROM unnest(p_member_ids) WITH ORDINALITY AS m(id, n) ORDER BY m.n;

  RETURN cardinality(p_member_ids);
END;
$$;

-- Admin only. Removes someone else (use leave_group for yourself). They lose
-- the conversation entirely — messages, participants and photos are all
-- gated on current membership — and their message notifications for it go.
CREATE FUNCTION public.remove_group_member(p_conversation_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
BEGIN
  IF private._lock_group_for_caller(v_caller, p_conversation_id) <> 'admin' THEN
    RAISE EXCEPTION 'not_group_admin' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_user_id = v_caller THEN
    RAISE EXCEPTION 'cannot_remove_self' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'group_member_not_found' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.notifications n
  WHERE n.user_id = p_user_id AND n.conversation_id = p_conversation_id AND n.type = 'message';
END;
$$;

-- Leave a group. Succession and deleting a group nobody is left in are the
-- group_member_removed trigger (section 12). Recorded as a departure
-- (section 3) unless the group is gone.
CREATE FUNCTION public.leave_group(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller   uuid := auth.uid();
  v_added_by uuid;
BEGIN
  PERFORM private._lock_group_for_caller(v_caller, p_conversation_id);

  DELETE FROM public.conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = v_caller
  RETURNING cp.added_by INTO v_added_by;

  DELETE FROM public.notifications n
  WHERE n.user_id = v_caller AND n.conversation_id = p_conversation_id AND n.type = 'message';

  IF NOT EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = p_conversation_id) THEN
    RETURN;
  END IF;

  INSERT INTO private.conversation_group_departures (conversation_id, user_id, added_by, left_at)
  VALUES (p_conversation_id, v_caller, v_added_by, now())
  ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET added_by = EXCLUDED.added_by, left_at = EXCLUDED.left_at;
END;
$$;

-- Admin only. NULL or blank clears the name (the app then names the group
-- after its members).
CREATE FUNCTION public.rename_group(p_conversation_id uuid, p_name text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_name   text := NULLIF(btrim(p_name), '');
BEGIN
  IF private._lock_group_for_caller(v_caller, p_conversation_id) <> 'admin' THEN
    RAISE EXCEPTION 'not_group_admin' USING ERRCODE = '42501';
  END IF;
  IF v_name IS NOT NULL AND char_length(v_name) > 50 THEN
    RAISE EXCEPTION 'group_invalid_name' USING ERRCODE = '22023';
  END IF;
  UPDATE public.conversations c SET name = v_name WHERE c.id = p_conversation_id;
END;
$$;

-- Admin only. Promote an eligible member to admin, or demote an admin
-- (yourself included) — never the last eligible admin; promote someone first.
CREATE FUNCTION public.set_group_member_role(p_conversation_id uuid, p_user_id uuid, p_role text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller  uuid := auth.uid();
  v_current text;
BEGIN
  IF private._lock_group_for_caller(v_caller, p_conversation_id) <> 'admin' THEN
    RAISE EXCEPTION 'not_group_admin' USING ERRCODE = '42501';
  END IF;
  IF p_role IS NULL OR p_role NOT IN ('admin', 'member') THEN
    RAISE EXCEPTION 'group_invalid_role' USING ERRCODE = '22023';
  END IF;
  SELECT cp.role INTO v_current
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_user_id;
  IF v_current IS NULL THEN
    RAISE EXCEPTION 'group_member_not_found' USING ERRCODE = '22023';
  END IF;
  -- Never make a hidden (suspended / pending-deletion) account an admin.
  IF p_role = 'admin' AND private.account_is_hidden(p_user_id) THEN
    RAISE EXCEPTION 'group_member_unavailable' USING ERRCODE = '42501';
  END IF;
  -- Never leave the group without an ELIGIBLE admin.
  IF v_current = 'admin' AND p_role = 'member' AND NOT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    WHERE cp.conversation_id = p_conversation_id AND cp.role = 'admin' AND cp.user_id <> p_user_id
      AND NOT private.account_is_hidden(cp.user_id)
  ) THEN
    RAISE EXCEPTION 'last_group_admin' USING ERRCODE = '22023';
  END IF;
  UPDATE public.conversation_participants cp
  SET role = p_role
  WHERE cp.conversation_id = p_conversation_id AND cp.user_id = p_user_id;
END;
$$;

-- ── 14. Reads that never reveal a message the caller can't see ──────────
-- The caller's own conversations with, per conversation, the newest message
-- THEY can see and how many of those are unread (capped at 100: show 99+),
-- plus their own read marker and inbox-hide flag. SECURITY INVOKER: every
-- row passes the caller's RLS (membership, join window, blocks, hidden
-- senders, moderation, lifecycle). Use this — not conversations.
-- last_message_at, which stays put for groups — for inbox order, unread
-- dots and badges. last_message_at is NULL when nothing is visible.
CREATE FUNCTION public.get_my_conversation_activity()
RETURNS TABLE (conversation_id uuid, kind text, last_message_at timestamptz, unread_count integer,
               last_read_at timestamptz, hidden_at timestamptz)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT cp.conversation_id,
         c.kind,
         (SELECT m.created_at FROM public.messages m
          WHERE m.conversation_id = cp.conversation_id
          ORDER BY m.created_at DESC LIMIT 1),
         (SELECT count(*)::integer FROM (
            SELECT 1 FROM public.messages m
            WHERE m.conversation_id = cp.conversation_id
              AND m.created_at > COALESCE(cp.last_read_at, '-infinity'::timestamptz)
              AND m.sender_id IS DISTINCT FROM (SELECT auth.uid())
            LIMIT 100) u),
         cp.last_read_at,
         cp.hidden_at
  FROM public.conversation_participants cp
  JOIN public.conversations c ON c.id = cp.conversation_id
  WHERE cp.user_id = (SELECT auth.uid());
$$;

-- A group's roster for one of its members: everyone except hidden accounts
-- (the caller always included), longest-standing first, with their
-- EFFECTIVE role and how far they have read — expressed as the newest
-- message the CALLER can see at or before that member's read marker, never
-- the raw marker (which may be the time of a message hidden from the
-- caller). The caller's own row carries their own marker.
CREATE FUNCTION public.get_group_members(p_conversation_id uuid)
RETURNS TABLE (user_id uuid, role text, joined_at timestamptz, read_through timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF private.account_is_hidden(v_me) OR NOT EXISTS (
    SELECT 1 FROM public.conversation_participants cp
    JOIN public.conversations c ON c.id = cp.conversation_id AND c.kind = 'group'
    WHERE cp.conversation_id = p_conversation_id AND cp.user_id = v_me
  ) THEN
    RAISE EXCEPTION 'not_group_member' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT cp.user_id,
         private._group_effective_role(cp.user_id, p_conversation_id),
         cp.joined_at,
         CASE WHEN cp.user_id = v_me THEN cp.last_read_at
              WHEN cp.last_read_at IS NULL THEN NULL
              ELSE (SELECT m.created_at FROM public.messages m
                    WHERE m.conversation_id = p_conversation_id
                      AND m.created_at <= cp.last_read_at
                      AND private.can_read_message(m.conversation_id, m.sender_id, m.created_at)
                      AND NOT COALESCE(m.id = ANY (private.moderated_ids_for_caller('message')), false)
                    ORDER BY m.created_at DESC LIMIT 1)
         END
  FROM public.conversation_participants cp
  WHERE cp.conversation_id = p_conversation_id
    AND (cp.user_id = v_me OR NOT private.account_is_hidden(cp.user_id))
  ORDER BY cp.joined_at, cp.user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_conversation_activity() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_group_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_conversation_activity() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_members(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.create_group_conversation(uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.add_group_members(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_group_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.leave_group(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rename_group(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_group_member_role(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_group_conversation(uuid[], text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.add_group_members(uuid, uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_group_member(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.leave_group(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rename_group(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_group_member_role(uuid, uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
