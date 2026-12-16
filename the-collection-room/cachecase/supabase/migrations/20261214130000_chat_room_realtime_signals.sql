-- CR4: CacheBooth chat rooms — Realtime invalidation signals (Community
-- Expansion, LOCAL).
--
-- Realtime carries no chat content. It only tells a signed-in collector who
-- is viewing a room that the room changed; the app then re-reads through the
-- existing secured RPCs (list_chat_room_messages, my_chat_room_restrictions,
-- get_chat_room), which apply every access, block, moderation and account
-- rule on each read. So:
--
--   * One private Realtime topic per account, chat_user:<uid>. Only that
--     account may join it (realtime.messages SELECT policy), and no client may
--     publish to it (there is no INSERT policy), so clients cannot generate
--     synchronization events or use presence on it.
--   * A signal is {room_id, kind} (plus the random id realtime.send adds):
--       message  a message was posted;
--       change   a loaded message may have changed (author deletion,
--                moderation hide/remove/restore, a sender's account hidden or
--                restored, staff badges);
--       access   the recipient's own access may have changed (gate, room
--                status or listing, a ban or mute, a block, account state).
--     Never a body, message id, sender, nonce, moderation reason, reporter,
--     administrator or sanction detail.
--   * Recipients are decided by the database at the moment of each change,
--     never by a channel authorization cached in Realtime: only collectors
--     holding a short viewer lease on the room (watch_chat_room, 120 s,
--     renewed every ~30 s by the open room screen), and for message/change only those who can read
--     the room right now (gate, listing, ban, account state — the same rule as
--     can_read_chat_room) and have no block either way with the message's
--     sender. A banned, blocked, suspended or deleting collector therefore
--     stops receiving room activity at once, even on an established socket.
--     Access signals go to the affected collector only (and also reach
--     a viewer whose lease lapsed in the last 10 minutes, so a reopened
--     room or a restored account is noticed; they carry nothing else).
--   * Fan-out is bounded by the room's current viewers, not by registered
--     accounts; with nobody viewing, a change writes nothing to Realtime.
--
-- No existing Realtime setting, publication or policy is changed; the DM
-- typing channels (public broadcast) are untouched.

-- ── 1. Viewer leases ──────────────────────────────────────────────────────
CREATE TABLE private.chat_room_viewers (
  room_id    uuid NOT NULL REFERENCES public.chat_rooms (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  -- Signals sent to this viewer about this room. Realtime delivers database
  -- broadcasts at most once (a replication reconnect skips what committed
  -- meanwhile), so each lease renewal returns this count and the client
  -- re-reads when it received fewer.
  signals    bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, user_id)
);
CREATE INDEX chat_room_viewers_user_idx ON private.chat_room_viewers (user_id);
ALTER TABLE private.chat_room_viewers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.chat_room_viewers FROM PUBLIC, anon, authenticated;

-- ── 2. Room readability for a given collector ─────────────────────────────
-- The same rule as private.chat_room_readable_ids() (which answers for
-- auth.uid()), for any collector, so a signal can be addressed at the moment
-- of the change. pgTAP checks the two agree.
CREATE FUNCTION private.chat_user_policy_pending(p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.policy_requirements r
     WHERE r.effective_at <= now()
       AND NOT EXISTS (
         SELECT 1 FROM public.policy_acceptances a
          WHERE a.user_id = p_user_id
            AND a.terms_version = r.terms_version
            AND a.privacy_version = r.privacy_version
            AND a.guidelines_version = r.guidelines_version
            AND a.age_confirmed_minimum >= r.minimum_age));
$$;

CREATE FUNCTION private.chat_room_readable_by(p_room_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p_room_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.chat_rooms r
      LEFT JOIN public.chat_room_members m ON m.room_id = r.id AND m.user_id = p_user_id
     WHERE r.id = p_room_id
       AND private.chat_rooms_enabled()
       AND NOT private.account_is_hidden(p_user_id)
       AND NOT private.chat_user_policy_pending(p_user_id)
       AND r.status IN ('active', 'read_only')
       AND (r.is_listed OR m.user_id IS NOT NULL)
       AND (r.access = 'open' OR m.user_id IS NOT NULL)
       AND NOT private.chat_room_has_active_sanction(r.id, p_user_id, 'ban'));
$$;

REVOKE ALL ON FUNCTION private.chat_user_policy_pending(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_readable_by(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Sending signals ────────────────────────────────────────────────────
CREATE FUNCTION private.chat_signal_send(p_user_id uuid, p_room_id uuid, p_kind text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- realtime.send never raises (it downgrades failures to a warning), so a
  -- Realtime problem can never fail the change that caused the signal.
  PERFORM realtime.send(
    jsonb_build_object('room_id', p_room_id, 'kind', p_kind),
    'chat_sync',
    'chat_user:' || p_user_id::text,
    true);
  UPDATE private.chat_room_viewers w SET signals = w.signals + 1
   WHERE w.room_id = p_room_id AND w.user_id = p_user_id;
END;
$$;

-- Current viewers of a room who may receive a message/change signal about
-- content by p_author (NULL: no single author, e.g. a hard delete).
CREATE FUNCTION private.chat_signal_room(p_room_id uuid, p_kind text, p_author uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v uuid;
BEGIN
  IF p_room_id IS NULL OR p_kind NOT IN ('message', 'change', 'access') THEN
    RETURN;
  END IF;
  FOR v IN
    SELECT w.user_id
      FROM private.chat_room_viewers w
     WHERE w.room_id = p_room_id
       -- Access signals also reach a recent viewer whose lease lapsed (it
       -- lapses once they lose access), so a room that reopens is noticed.
       AND w.expires_at > now() - CASE WHEN p_kind = 'access' THEN interval '10 minutes' ELSE interval '0' END
       AND (p_kind = 'access' OR (
             private.chat_room_readable_by(p_room_id, w.user_id)
             AND (p_author IS NULL OR w.user_id = p_author OR NOT EXISTS (
                   SELECT 1 FROM public.user_blocks b
                    WHERE (b.blocker_id = w.user_id AND b.blocked_id = p_author)
                       OR (b.blocker_id = p_author AND b.blocked_id = w.user_id)))))
  LOOP
    PERFORM private.chat_signal_send(v, p_room_id, p_kind);
  END LOOP;
END;
$$;

-- A collector's own access may have changed: tell them about every room they
-- are viewing.
CREATE FUNCTION private.chat_signal_user_access(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r uuid;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;
  FOR r IN
    SELECT w.room_id FROM private.chat_room_viewers w
     WHERE w.user_id = p_user_id AND w.expires_at > now() - interval '10 minutes'
  LOOP
    PERFORM private.chat_signal_send(p_user_id, r, 'access');
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.chat_signal_send(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_signal_room(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_signal_user_access(uuid) FROM PUBLIC, anon, authenticated;

-- ── 4. Triggers ───────────────────────────────────────────────────────────
-- Messages: one signal per (room, sender) per statement. Realtime delivers a
-- signal only after its transaction commits, so a re-read on arrival sees the
-- change (no assumption that created_at is commit order).
CREATE FUNCTION private.chat_messages_signal_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  x record;
BEGIN
  FOR x IN SELECT DISTINCT n.room_id, n.sender_id FROM new_rows n LOOP
    PERFORM private.chat_signal_room(x.room_id, 'message', x.sender_id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE FUNCTION private.chat_messages_signal_update()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  x record;
BEGIN
  FOR x IN
    SELECT DISTINCT n.room_id, n.sender_id
      FROM new_rows n JOIN old_rows o ON o.id = n.id
     WHERE n.deleted_at IS DISTINCT FROM o.deleted_at OR n.body IS DISTINCT FROM o.body
  LOOP
    PERFORM private.chat_signal_room(x.room_id, 'change', x.sender_id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE FUNCTION private.chat_messages_signal_delete()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r uuid;
BEGIN
  -- Hard deletes (account deletion cascade, retention): the sender may be
  -- gone, so no block filter; the signal carries nothing about them.
  FOR r IN SELECT DISTINCT o.room_id FROM old_rows o LOOP
    PERFORM private.chat_signal_room(r, 'change', NULL);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER chat_room_messages_signal_insert
  AFTER INSERT ON public.chat_room_messages
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private.chat_messages_signal_insert();
CREATE TRIGGER chat_room_messages_signal_update
  AFTER UPDATE ON public.chat_room_messages
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private.chat_messages_signal_update();
CREATE TRIGGER chat_room_messages_signal_delete
  AFTER DELETE ON public.chat_room_messages
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION private.chat_messages_signal_delete();

-- Moderation of a room message (hide, remove, restore/lift).
CREATE FUNCTION private.chat_moderation_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  m record;
BEGIN
  SELECT cm.room_id, cm.sender_id INTO m FROM public.chat_room_messages cm WHERE cm.id = NEW.target_id;
  IF FOUND THEN
    PERFORM private.chat_signal_room(m.room_id, 'change', m.sender_id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER moderated_content_chat_signal
  AFTER INSERT OR UPDATE ON public.moderated_content
  FOR EACH ROW WHEN (NEW.target_type = 'room_message')
  EXECUTE FUNCTION private.chat_moderation_signal();

-- Room bans and mutes: the sanctioned collector only (whether or not they are
-- viewing right now, so a lifted ban reaches the "can't access" screen).
CREATE FUNCTION private.chat_sanction_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  s record;
BEGIN
  IF TG_OP = 'DELETE' THEN s := OLD; ELSE s := NEW; END IF;
  PERFORM private.chat_signal_send(s.user_id, s.room_id, 'access');
  RETURN NULL;
END;
$$;
CREATE TRIGGER chat_room_sanctions_signal
  AFTER INSERT OR UPDATE OR DELETE ON public.chat_room_sanctions
  FOR EACH ROW EXECUTE FUNCTION private.chat_sanction_signal();

-- Blocks hide messages both ways: both collectors re-read the rooms they view.
CREATE FUNCTION private.chat_block_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  b record;
BEGIN
  IF TG_OP = 'DELETE' THEN b := OLD; ELSE b := NEW; END IF;
  PERFORM private.chat_signal_user_access(b.blocker_id);
  PERFORM private.chat_signal_user_access(b.blocked_id);
  RETURN NULL;
END;
$$;
CREATE TRIGGER user_blocks_chat_signal
  AFTER INSERT OR DELETE ON public.user_blocks
  FOR EACH ROW EXECUTE FUNCTION private.chat_block_signal();

-- Account suspension or pending deletion: the collector loses access, and
-- their messages disappear for everyone (or reappear when lifted).
CREATE FUNCTION private.chat_account_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid;
  r uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN v_user := OLD.user_id; ELSE v_user := NEW.user_id; END IF;
  PERFORM private.chat_signal_user_access(v_user);
  FOR r IN
    SELECT DISTINCT w.room_id FROM private.chat_room_viewers w
     WHERE w.expires_at > now()
       AND EXISTS (SELECT 1 FROM public.chat_room_messages m WHERE m.room_id = w.room_id AND m.sender_id = v_user)
  LOOP
    PERFORM private.chat_signal_room(r, 'change', NULL);
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER account_suspensions_chat_signal
  AFTER INSERT OR UPDATE ON public.account_suspensions
  FOR EACH ROW EXECUTE FUNCTION private.chat_account_signal();
CREATE TRIGGER account_lifecycle_chat_signal
  AFTER INSERT OR UPDATE OR DELETE ON public.account_lifecycle
  FOR EACH ROW EXECUTE FUNCTION private.chat_account_signal();

-- Room state (status, listing, access, slow mode, name, description).
CREATE FUNCTION private.chat_room_state_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF (OLD.status, OLD.is_listed, OLD.access, OLD.slow_mode_seconds, OLD.name, OLD.description)
     IS DISTINCT FROM (NEW.status, NEW.is_listed, NEW.access, NEW.slow_mode_seconds, NEW.name, NEW.description) THEN
    PERFORM private.chat_signal_room(NEW.id, 'access');
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER chat_rooms_signal
  AFTER UPDATE ON public.chat_rooms
  FOR EACH ROW EXECUTE FUNCTION private.chat_room_state_signal();

-- The launch gate: every room's current viewers.
CREATE FUNCTION private.chat_gate_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  r uuid;
BEGIN
  IF OLD.enabled IS DISTINCT FROM NEW.enabled THEN
    FOR r IN SELECT DISTINCT w.room_id FROM private.chat_room_viewers w WHERE w.expires_at > now() - interval '10 minutes' LOOP
      PERFORM private.chat_signal_room(r, 'access');
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER chat_rooms_config_signal
  AFTER UPDATE ON private.chat_rooms_config
  FOR EACH ROW EXECUTE FUNCTION private.chat_gate_signal();

-- Room roles: staff badges change for everyone; a removed membership can
-- change the member's own access (unlisted or invite-only rooms).
CREATE FUNCTION private.chat_member_signal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM private.chat_signal_send(OLD.user_id, OLD.room_id, 'access');
    IF OLD.role IN ('owner', 'moderator') THEN
      PERFORM private.chat_signal_room(OLD.room_id, 'change');
    END IF;
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.role IN ('owner', 'moderator') THEN
      PERFORM private.chat_signal_room(NEW.room_id, 'change');
    END IF;
  ELSIF OLD.role IS DISTINCT FROM NEW.role THEN
    PERFORM private.chat_signal_room(NEW.room_id, 'change');
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER chat_room_members_signal
  AFTER INSERT OR UPDATE OR DELETE ON public.chat_room_members
  FOR EACH ROW EXECUTE FUNCTION private.chat_member_signal();

REVOKE ALL ON FUNCTION private.chat_messages_signal_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_messages_signal_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_messages_signal_delete() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_moderation_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_sanction_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_block_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_account_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_room_state_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_gate_signal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_member_signal() FROM PUBLIC, anon, authenticated;

-- ── 5. Viewer lease RPCs ──────────────────────────────────────────────────
-- The open room screen calls watch_chat_room on entry, after (re)subscribing,
-- and every ~30 s; a lease lapses 120 s after the last call, so a few late
-- renewals (delayed timers) are tolerated. Only a collector who can read the
-- room right now gets one.
-- Returns {lease: seconds, signals: count sent so far to this viewer about
-- this room (see chat_room_viewers.signals)}.
CREATE FUNCTION public.watch_chat_room(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_signals bigint;
  c_lease constant integer := 120;
BEGIN
  v_uid := private.chat_require_active_caller();
  IF p_room_id IS NULL THEN
    RAISE EXCEPTION 'invalid_argument' USING ERRCODE = '22023', HINT = 'A room is required.';
  END IF;
  -- A refused collector keeps no new lease; an existing one simply lapses,
  -- and signals are addressed by eligibility at send time meanwhile.
  IF NOT private.can_read_chat_room(p_room_id) THEN
    RAISE EXCEPTION 'chat_room_unavailable' USING ERRCODE = '42501';
  END IF;
  INSERT INTO private.chat_room_viewers (room_id, user_id, expires_at)
  VALUES (p_room_id, v_uid, now() + make_interval(secs => c_lease))
  ON CONFLICT (room_id, user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at
  RETURNING signals INTO v_signals;
  -- Keep the table small: drop this room's long-lapsed leases.
  DELETE FROM private.chat_room_viewers w
   WHERE w.room_id = p_room_id AND w.expires_at < now() - interval '10 minutes';
  RETURN jsonb_build_object('lease', c_lease, 'signals', v_signals);
END;
$$;

CREATE FUNCTION public.unwatch_chat_room(p_room_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM private.chat_room_viewers w WHERE w.room_id = p_room_id AND w.user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.watch_chat_room(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unwatch_chat_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.watch_chat_room(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unwatch_chat_room(uuid) TO authenticated;

-- ── 6. Realtime authorization ─────────────────────────────────────────────
-- A signed-in collector may join only their own chat_user topic, as a private
-- broadcast channel, and only that topic's rows qualify (the joined topic and
-- the row's topic must both be theirs). No INSERT policy: clients cannot
-- publish or track presence there. Other topics are unaffected.
CREATE POLICY cachecase_chat_user_signals_read ON realtime.messages
  FOR SELECT TO authenticated
  USING (
    realtime.messages.extension = 'broadcast'
    AND realtime.messages.topic = 'chat_user:' || (SELECT auth.uid())::text
    AND (SELECT realtime.topic()) = realtime.messages.topic
  );
