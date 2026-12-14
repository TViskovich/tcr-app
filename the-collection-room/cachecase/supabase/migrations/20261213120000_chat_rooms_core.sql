-- CR2A: CacheBooth chat rooms — core schema (Community Expansion, LOCAL).
--
-- Community chat rooms are kept separate from direct and group messages
-- (public.conversations / public.messages): they share no tables and no
-- DM triggers. They reuse only the shared account-lifecycle, write and block
-- guards. One room per row; there is never a table per room.
--
-- Objects:
--   private.chat_rooms_config     server-side launch gate (singleton; off)
--   public.chat_rooms             rooms; the official CacheCase room is seeded
--                                 unlisted, behind the disabled gate
--   public.chat_room_members      membership and explicit room roles
--   public.chat_room_messages     persistent text messages
--   public.chat_room_pins         each collector's pinned rooms
--   public.chat_room_sanctions    room mutes and bans (written by later admin RPCs)
--
-- Access model (enforced by private.chat_room_readable_ids / can_*_chat_room):
--   * Nothing is readable while the launch gate is off — listed or not, member
--     or not. is_listed is not a bypass.
--   * A room is readable by a signed-in collector who is not hidden
--     (suspended, pending deletion or policy acknowledgment outstanding), when
--     the room is active or read-only, listed or the caller is a member,
--     open or the caller is a member, and the caller has no active room ban.
--     Bans apply to open rooms too.
--   * A room accepts the caller's messages only if it is readable, active
--     (not read-only), and the caller has no active room mute. Muted
--     collectors can still read. (Sending itself arrives in CR2B.)
--
-- Clients cannot write to rooms, memberships, messages or sanctions. There
-- are no INSERT, UPDATE or DELETE grants or policies. Roles therefore cannot
-- be self-assigned, and senders cannot be impersonated. Messages are created
-- only by the CR2B SECURITY DEFINER RPC, which stamps sender_id = auth.uid().
-- Clients can only pin and unpin rooms they can read, for themselves.
--
-- Messages:
--   * Bodies are 1–2000 characters and must contain a visible character:
--     NULL, empty and whitespace-only bodies (including Unicode spaces and
--     zero-width characters) are rejected by constraint.
--   * The retry key (client_nonce) is unique per (sender, room), so a retry
--     can be made atomic with INSERT … ON CONFLICT, and a nonce reused in
--     another room can never resolve to an unrelated message.
--   * Author deletion is a tombstone (deleted_at set, body cleared). The row
--     stays, so the CR2B rate limit (counted by sender over all rows) cannot be
--     bypassed by deleting messages. Tombstones are hidden from clients.
--   * created_at is stamped by the server. sender_id, room_id, created_at and
--     client_nonce are immutable, and a tombstone cannot be revived.
--   * Permanent account deletion removes the collector's messages (D3,
--     ON DELETE CASCADE from auth.users). Report evidence is a snapshot in
--     public.content_reports and is unaffected; room_message reporting and
--     moderation arrive in a later phase.
--
-- Deferred (not in this migration): send/list/delete RPCs and rate limits
-- (D6: 8 per 30 s, 120 per hour; slow mode default off), sanction and role
-- admin RPCs, moderation integration (room_message target type), account
-- export, retention purge (D7 target 12 months, not automated), Realtime.

-- ── 1. Launch gate ────────────────────────────────────────────────────────
-- Same singleton shape as private.item_image_cleanup_config. Off by default;
-- only a migration or an operator (postgres) can turn it on.
CREATE TABLE private.chat_rooms_config (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled    boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_by text NOT NULL DEFAULT current_user
);
INSERT INTO private.chat_rooms_config (id, enabled) VALUES (true, false);
ALTER TABLE private.chat_rooms_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.chat_rooms_config FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.chat_rooms_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$ SELECT COALESCE((SELECT c.enabled FROM private.chat_rooms_config c WHERE c.id), false); $$;

-- ── 2. Body validation ────────────────────────────────────────────────────
-- True when the text holds at least one character that is not whitespace or
-- an invisible spacer (Unicode spaces, zero-width characters, BOM).
CREATE FUNCTION private.chat_text_has_content(p_text text)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = ''
AS $$
  SELECT p_text IS NOT NULL
     AND p_text ~ '[^[:space:]  ᠎ -‏    ⁠　﻿]';
$$;

-- ── 3. Tables ─────────────────────────────────────────────────────────────
CREATE TABLE public.chat_rooms (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              text NOT NULL UNIQUE
                      CHECK (slug ~ '^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$'),
  name              text NOT NULL
                      CHECK (char_length(name) BETWEEN 1 AND 60 AND name = btrim(name)),
  description       text CHECK (description IS NULL OR char_length(description) <= 200),
  kind              text NOT NULL DEFAULT 'official' CHECK (kind IN ('official')),
  access            text NOT NULL DEFAULT 'open' CHECK (access IN ('open', 'members')),
  status            text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'read_only', 'archived')),
  is_listed         boolean NOT NULL DEFAULT false,
  slow_mode_seconds integer NOT NULL DEFAULT 0 CHECK (slow_mode_seconds BETWEEN 0 AND 3600),
  sort_order        integer NOT NULL DEFAULT 0,
  created_by        uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_rooms_created_by_idx ON public.chat_rooms (created_by) WHERE created_by IS NOT NULL;

CREATE TABLE public.chat_room_members (
  room_id   uuid NOT NULL REFERENCES public.chat_rooms (id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role      text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'moderator', 'owner')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX chat_room_members_user_idx ON public.chat_room_members (user_id);

CREATE TABLE public.chat_room_messages (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id      uuid NOT NULL REFERENCES public.chat_rooms (id) ON DELETE RESTRICT,
  sender_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body         text,
  client_nonce uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  deleted_by   uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT chat_room_messages_body_check CHECK (
    (deleted_at IS NULL AND body IS NOT NULL AND char_length(body) BETWEEN 1 AND 2000
       AND private.chat_text_has_content(body))
    OR (deleted_at IS NOT NULL AND body IS NULL)),
  CONSTRAINT chat_room_messages_deleted_by_check CHECK (deleted_at IS NOT NULL OR deleted_by IS NULL),
  CONSTRAINT chat_room_messages_nonce_key UNIQUE (sender_id, room_id, client_nonce)
);
-- History, newest first, keyset-paginated by (created_at, id).
CREATE INDEX chat_room_messages_room_page_idx
  ON public.chat_room_messages (room_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
-- Per-sender window (rate limits, counted over all rows), export, deletion.
CREATE INDEX chat_room_messages_sender_created_idx
  ON public.chat_room_messages (sender_id, created_at DESC);
CREATE INDEX chat_room_messages_deleted_by_idx
  ON public.chat_room_messages (deleted_by) WHERE deleted_by IS NOT NULL;

CREATE TABLE public.chat_room_pins (
  user_id   uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  room_id   uuid NOT NULL REFERENCES public.chat_rooms (id) ON DELETE CASCADE,
  pinned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, room_id)
);
CREATE INDEX chat_room_pins_room_idx ON public.chat_room_pins (room_id);

CREATE TABLE public.chat_room_sanctions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id     uuid NOT NULL REFERENCES public.chat_rooms (id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('mute', 'ban')),
  reason      text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  created_by  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz CHECK (expires_at IS NULL OR expires_at > created_at),
  lifted_at   timestamptz,
  lifted_by   uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  lift_reason text CHECK (lift_reason IS NULL OR char_length(btrim(lift_reason)) BETWEEN 3 AND 500),
  CONSTRAINT chat_room_sanctions_lift_check
    CHECK (lifted_at IS NOT NULL OR (lifted_by IS NULL AND lift_reason IS NULL))
);
CREATE INDEX chat_room_sanctions_active_idx
  ON public.chat_room_sanctions (room_id, user_id, kind) WHERE lifted_at IS NULL;
CREATE INDEX chat_room_sanctions_user_idx ON public.chat_room_sanctions (user_id);
CREATE INDEX chat_room_sanctions_created_by_idx ON public.chat_room_sanctions (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX chat_room_sanctions_lifted_by_idx ON public.chat_room_sanctions (lifted_by) WHERE lifted_by IS NOT NULL;

-- ── 4. Message integrity ──────────────────────────────────────────────────
-- Runs for every writer, including SECURITY DEFINER RPCs and the service
-- role: the server owns created_at; identity columns never change; a
-- tombstone is final.
CREATE FUNCTION private.chat_room_message_integrity()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_at := now();
    IF NEW.deleted_at IS NOT NULL OR NEW.deleted_by IS NOT NULL THEN
      RAISE EXCEPTION 'chat_message_invalid' USING ERRCODE = '22023', HINT = 'A new message cannot be deleted.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.room_id IS DISTINCT FROM OLD.room_id
     OR NEW.sender_id IS DISTINCT FROM OLD.sender_id OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.client_nonce IS DISTINCT FROM OLD.client_nonce THEN
    RAISE EXCEPTION 'chat_message_immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.deleted_at IS NOT NULL AND (NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.body IS NOT NULL) THEN
    RAISE EXCEPTION 'chat_message_immutable' USING ERRCODE = '42501', HINT = 'A deleted message stays deleted.';
  END IF;
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NULL AND NEW.body IS DISTINCT FROM OLD.body THEN
    RAISE EXCEPTION 'chat_message_immutable' USING ERRCODE = '42501', HINT = 'Messages cannot be edited.';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER chat_room_message_integrity BEFORE INSERT OR UPDATE ON public.chat_room_messages
  FOR EACH ROW EXECUTE FUNCTION private.chat_room_message_integrity();

-- A pin is always stamped now() and always belongs to the signed-in caller.
CREATE FUNCTION private.chat_room_pin_stamp()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.pinned_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER chat_room_pin_stamp BEFORE INSERT ON public.chat_room_pins
  FOR EACH ROW EXECUTE FUNCTION private.chat_room_pin_stamp();

-- ── 5. Access helpers ─────────────────────────────────────────────────────
-- All use auth.uid(), so they only ever describe the caller's own access.
-- They check authentication, the launch gate and account restrictions
-- themselves, so they stay correct inside SECURITY DEFINER RPCs where RLS
-- does not apply.
CREATE FUNCTION private.chat_room_has_active_sanction(p_room_id uuid, p_user_id uuid, p_kind text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_room_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.chat_room_sanctions s
     WHERE s.room_id = p_room_id AND s.user_id = p_user_id AND s.kind = p_kind
       AND s.lifted_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now()));
$$;

-- Every room the caller may read, evaluated once per statement in policies.
CREATE FUNCTION private.chat_room_readable_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(array_agg(r.id), '{}')
    FROM public.chat_rooms r
    LEFT JOIN public.chat_room_members m ON m.room_id = r.id AND m.user_id = auth.uid()
   WHERE auth.uid() IS NOT NULL
     AND private.chat_rooms_enabled()
     AND NOT private.caller_is_hidden()
     AND r.status IN ('active', 'read_only')
     AND (r.is_listed OR m.user_id IS NOT NULL)
     AND (r.access = 'open' OR m.user_id IS NOT NULL)
     AND NOT private.chat_room_has_active_sanction(r.id, auth.uid(), 'ban');
$$;

CREATE FUNCTION private.can_read_chat_room(p_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_room_id IS NOT NULL AND p_room_id = ANY (private.chat_room_readable_ids());
$$;

-- For the CR2B send RPC. Also refuses callers the shared write guard would
-- refuse (suspended, pending deletion, policy acknowledgment outstanding).
CREATE FUNCTION private.can_send_chat_room(p_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.can_read_chat_room(p_room_id)
     AND NOT private.account_is_hidden(auth.uid())
     AND NOT private.caller_policy_pending()
     AND EXISTS (SELECT 1 FROM public.chat_rooms r WHERE r.id = p_room_id AND r.status = 'active')
     AND NOT private.chat_room_has_active_sanction(p_room_id, auth.uid(), 'mute');
$$;

REVOKE ALL ON FUNCTION private.chat_rooms_enabled() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_has_active_sanction(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.can_send_chat_room(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_message_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_pin_stamp() FROM PUBLIC, anon, authenticated;
-- Policies evaluate these as the caller, so signed-in collectors need them.
-- They reveal only the caller's own access.
REVOKE ALL ON FUNCTION private.chat_room_readable_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_read_chat_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.chat_room_readable_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_read_chat_room(uuid) TO authenticated;
-- private.chat_text_has_content stays executable: it is pure, reads nothing,
-- and runs inside the message body constraint for every writer.

-- ── 6. Grants ─────────────────────────────────────────────────────────────
-- The schema's default privileges grant everything to anon and authenticated;
-- take it all back and grant only what clients need.
REVOKE ALL ON public.chat_rooms, public.chat_room_members, public.chat_room_messages,
              public.chat_room_pins, public.chat_room_sanctions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.chat_rooms, public.chat_room_members, public.chat_room_messages TO authenticated;
GRANT SELECT, DELETE ON public.chat_room_pins TO authenticated;
GRANT INSERT (room_id) ON public.chat_room_pins TO authenticated;

-- ── 7. Row-level security ─────────────────────────────────────────────────
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_room_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_room_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_room_sanctions ENABLE ROW LEVEL SECURITY;

CREATE POLICY chat_rooms_select ON public.chat_rooms FOR SELECT TO authenticated
  USING (id = ANY ((SELECT private.chat_room_readable_ids())::uuid[]));

CREATE POLICY chat_room_members_select_own ON public.chat_room_members FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY chat_room_messages_select ON public.chat_room_messages FOR SELECT TO authenticated
  USING (deleted_at IS NULL AND room_id = ANY ((SELECT private.chat_room_readable_ids())::uuid[]));

CREATE POLICY chat_room_pins_select_own ON public.chat_room_pins FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY chat_room_pins_insert_own ON public.chat_room_pins FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND private.can_read_chat_room(room_id));
CREATE POLICY chat_room_pins_delete_own ON public.chat_room_pins FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- chat_room_sanctions: no client policy. A collector's own mute or ban is
-- exposed later through an RPC, never the moderator's reason.

-- Shared guards: the same restrictive lifecycle read guard and statement-level
-- write guard every public table carries (20261103120000).
CREATE POLICY account_lifecycle_read_guard ON public.chat_rooms AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden()));
CREATE POLICY account_lifecycle_read_guard ON public.chat_room_members AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden()));
CREATE POLICY account_lifecycle_read_guard ON public.chat_room_messages AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden())
         AND NOT COALESCE(sender_id = ANY ((SELECT private.hidden_account_ids())::uuid[]), false));
CREATE POLICY account_lifecycle_read_guard ON public.chat_room_pins AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden()));
CREATE POLICY account_lifecycle_read_guard ON public.chat_room_sanctions AS RESTRICTIVE FOR SELECT TO public
  USING (NOT (SELECT private.caller_is_hidden()));

-- D4: a block hides messages in both directions; it never stops either
-- collector reading or posting in a shared room.
CREATE POLICY user_block_read_guard ON public.chat_room_messages AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT COALESCE(sender_id = ANY ((SELECT private.block_related_ids())::uuid[]), false));

CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.chat_rooms
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();
CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.chat_room_members
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();
CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.chat_room_messages
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();
CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.chat_room_pins
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();
CREATE TRIGGER account_write_guard BEFORE INSERT OR UPDATE OR DELETE ON public.chat_room_sanctions
  FOR EACH STATEMENT EXECUTE FUNCTION private.guard_account_write();

-- ── 8. Official room ──────────────────────────────────────────────────────
-- Seeded unlisted, behind the disabled launch gate: invisible to everyone.
INSERT INTO public.chat_rooms (slug, name, description, kind, access, status, is_listed, sort_order)
VALUES ('cachecase', 'CacheCase', 'Official community room', 'official', 'open', 'active', false, 0);
