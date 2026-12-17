-- CR5: CacheBooth chat rooms — one viewer lease per device (Community
-- Expansion; follows 20261214130000_chat_room_realtime_signals.sql).
--
-- Defect fixed: leases were keyed by (room, collector), so the same account
-- open in the same room on two devices shared ONE lease. When either device
-- left the room (unwatch_chat_room), the other device's lease went with it:
-- no signals were sent to it, and because none were sent none were counted,
-- so the missed-signal check (chat_room_viewers.signals) could not notice.
-- That device stayed stale until its next renewal re-created the lease, and
-- whatever changed in between was never signalled at all.
--
-- Now each open room screen passes a random client id. Leases are keyed by
-- (room, collector, client); releasing one never touches another. Signals
-- are still addressed per collector (their one private topic reaches all of
-- their devices), so each collector is signalled once however many devices
-- they have, and every one of their leases in the room counts the signal.
--
-- Bound: the client id is chosen by the client, so a collector keeps at most
-- 5 leases per room (the longest-idle are dropped first); the fan-out is
-- per collector, not per lease, so extra leases never multiply signals.
--
-- Calls without a client id (none exist outside Community Expansion) use the
-- nil uuid, i.e. one shared lease per collector as before.

-- ── 1. Viewer leases per device ───────────────────────────────────────────
ALTER TABLE private.chat_room_viewers
  ADD COLUMN client_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000';
ALTER TABLE private.chat_room_viewers DROP CONSTRAINT chat_room_viewers_pkey;
ALTER TABLE private.chat_room_viewers ADD PRIMARY KEY (room_id, user_id, client_id);

-- ── 2. Signals: once per collector, counted on each of their leases ──────
-- chat_signal_send already counts the signal on every lease the collector
-- holds in the room (it matches room and collector only); unchanged.

CREATE OR REPLACE FUNCTION private.chat_signal_room(p_room_id uuid, p_kind text, p_author uuid DEFAULT NULL)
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
    -- DISTINCT: one signal per collector, however many devices.
    SELECT DISTINCT w.user_id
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

CREATE OR REPLACE FUNCTION private.chat_signal_user_access(p_user_id uuid)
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
    -- DISTINCT: one signal per room, however many devices.
    SELECT DISTINCT w.room_id FROM private.chat_room_viewers w
     WHERE w.user_id = p_user_id AND w.expires_at > now() - interval '10 minutes'
  LOOP
    PERFORM private.chat_signal_send(p_user_id, r, 'access');
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.chat_signal_room(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.chat_signal_user_access(uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. Lease RPCs with a client id ───────────────────────────────────────
-- Replaced, not overloaded: a second signature with a defaulted argument
-- would make one-argument calls ambiguous.
DROP FUNCTION public.watch_chat_room(uuid);
DROP FUNCTION public.unwatch_chat_room(uuid);

-- Returns {lease: seconds, signals: count sent so far under THIS device's
-- lease (see chat_room_viewers.signals)}.
CREATE FUNCTION public.watch_chat_room(p_room_id uuid, p_client_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_client uuid := COALESCE(p_client_id, '00000000-0000-0000-0000-000000000000'::uuid);
  v_signals bigint;
  c_lease constant integer := 120;
  c_max_devices constant integer := 5;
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
  -- clock_timestamp(), not now(): leases taken within one transaction still
  -- get distinct times, so "longest-idle" below is always well defined.
  INSERT INTO private.chat_room_viewers (room_id, user_id, client_id, expires_at)
  VALUES (p_room_id, v_uid, v_client, clock_timestamp() + make_interval(secs => c_lease))
  ON CONFLICT (room_id, user_id, client_id) DO UPDATE SET expires_at = EXCLUDED.expires_at
  RETURNING signals INTO v_signals;
  -- At most c_max_devices leases per collector and room: drop the
  -- longest-idle others.
  DELETE FROM private.chat_room_viewers w
   WHERE w.room_id = p_room_id AND w.user_id = v_uid AND w.client_id <> v_client
     AND w.client_id IN (
       SELECT o.client_id FROM private.chat_room_viewers o
        WHERE o.room_id = p_room_id AND o.user_id = v_uid AND o.client_id <> v_client
        ORDER BY o.expires_at DESC
       OFFSET c_max_devices - 1);
  -- Keep the table small: drop this room's long-lapsed leases.
  DELETE FROM private.chat_room_viewers w
   WHERE w.room_id = p_room_id AND w.expires_at < now() - interval '10 minutes';
  RETURN jsonb_build_object('lease', c_lease, 'signals', v_signals);
END;
$$;

-- Releases only this device's lease.
CREATE FUNCTION public.unwatch_chat_room(p_room_id uuid, p_client_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM private.chat_room_viewers w
   WHERE w.room_id = p_room_id AND w.user_id = auth.uid()
     AND w.client_id = COALESCE(p_client_id, '00000000-0000-0000-0000-000000000000'::uuid);
END;
$$;

REVOKE ALL ON FUNCTION public.watch_chat_room(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.unwatch_chat_room(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.watch_chat_room(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.unwatch_chat_room(uuid, uuid) TO authenticated;
