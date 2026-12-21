import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';

import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CollectionPreviewCard } from '@/components/collection/collection-preview-card';
import { CreateFolderModal } from '@/components/collection/create-folder-modal';
import { GrailsPublicNote } from '@/components/profile-v2/grails-public-note';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import { resolveCovers } from '@/hooks/use-collection';
import { insertGrailSlot, replaceGrailSlot, useGrailSlots } from '@/hooks/use-grail-slots';
import { useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import { parseGrailChooserParams, type RawGrailChooserParams } from '@/lib/grail-chooser-target';
import { useAuth } from '@/lib/auth';
import { invalidateOwnProfileCache } from '@/lib/own-profile-cache';
import { supabase } from '@/lib/supabase';
import type { Folder } from '@/types';
import { useBottomContentPadding } from '@/lib/floating-tab-bar-layout';

const NUM_COLUMNS = 3;
const GRID_GAP = 10;
const HORIZONTAL_PADDING = 16;

// hooks/use-collection.ts's useFolders() doesn't surface query errors
// (its own `const { data } = await query` discards them), and this
// picker needs a real error+retry state — a local fetch instead of
// modifying that shared hook. Owner-scoped only (no publicOnly option;
// this screen only ever runs for the signed-in user managing their own
// Grails). Reuses resolveCovers (already exported, not hook-specific) so
// cover_source:'first_card' folders still resolve correctly.
function useOwnFoldersForPicker(userId: string | undefined) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Guards against a slower, superseded request (e.g. a fast refresh()
  // call landing before an earlier one's response arrives, or the
  // component unmounting mid-flight) committing stale state after a
  // newer request has already started, finished, or the component is
  // gone.
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;

    if (!userId) {
      setFolders([]);
      setItemCounts({});
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await supabase
        .from('folders')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (queryError) throw queryError;

      const resolved = await resolveCovers((data ?? []) as Folder[]);
      const sorted = resolved.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

      let counts: Record<string, number> = {};
      const folderIds = sorted.map((f) => f.id);
      if (folderIds.length) {
        const { data: rows, error: countError } = await supabase
          .from('collection_items')
          .select('folder_id')
          .eq('collection_status', 'active')
          .in('folder_id', folderIds);
        if (countError) throw countError;
        counts = {};
        for (const row of (rows ?? []) as { folder_id: string }[]) {
          counts[row.folder_id] = (counts[row.folder_id] ?? 0) + 1;
        }
      }

      if (requestIdRef.current !== requestId) return; // superseded — discard
      setFolders(sorted);
      setItemCounts(counts);
    } catch (e) {
      console.error('[pick-collection] load failed:', e);
      if (requestIdRef.current !== requestId) return;
      setError(e instanceof Error ? e.message : 'Failed to load collections.');
      setFolders([]);
      setItemCounts({});
    } finally {
      if (requestIdRef.current === requestId) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  // Unmount cleanup — bumps requestIdRef so an in-flight request that
  // resolves after this hook's owner has unmounted can never match
  // requestId anymore, and its success/error/finally branches all become
  // no-ops instead of calling setState on an unmounted component.
  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  return { folders, itemCounts, loading, error, refresh: load };
}

// Collection Grail slot picker. Folders are flat in this schema (no
// parent_folder_id / hierarchy column exists anywhere) — every folder
// returned here is equally selectable, there is no parent-vs-child
// distinction to make.
export default function PickGrailCollectionScreen() {
  const router = useRouter();
  // The floating tab bar overlays the grid's bottom row; SafeAreaView already
  // pads the bottom inset.
  const bottomPadding = useBottomContentPadding({ insetAppliedByContainer: true });
  const rawParams = useLocalSearchParams<RawGrailChooserParams>();
  // Deliberately depends on rawParams' individual fields, not the whole
  // object — useLocalSearchParams() returns a new object reference every
  // render, so depending on it directly would recompute (and re-run the
  // invalid-target check below) on every render regardless of whether
  // any actual param value changed.
  const target = useMemo(
    () => parseGrailChooserParams(rawParams),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawParams.slotIndex, rawParams.mode, rawParams.expectedSlotId, rawParams.expectedEntryType, rawParams.expectedRefId],
  );

  const hasShownInvalidAlertRef = useRef(false);
  useEffect(() => {
    if (target || hasShownInvalidAlertRef.current) return;
    hasShownInvalidAlertRef.current = true;
    Alert.alert('Invalid Grail Slot', undefined, [
      { text: 'OK', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) },
    ]);
  }, [target, router]);

  const { session, loading: authLoading } = useAuth();
  const currentUserId = session?.user?.id;

  const {
    folders,
    itemCounts,
    loading: foldersLoading,
    error: foldersError,
    refresh: refreshFolders,
  } = useOwnFoldersForPicker(target ? currentUserId : undefined);
  const {
    slots: grailSlots,
    loading: slotsLoading,
    error: slotsError,
    refresh: refreshSlots,
  } = useGrailSlots(target ? currentUserId : undefined);
  // One batched call for the whole grid — never one signing request per
  // tile (item-images beta privacy hardening, Phase 3D). Owner-only picker
  // (useOwnFoldersForPicker scopes to currentUserId), so every id here is
  // an owner+public or owner+private folder, always authorized.
  // Thumbnail-sized covers: the same small preview tier as item tiles.
  // coverSource: URL + stable cacheKey (token-backed for first_card covers).
  const { coverSource: folderCoverSource } = useSignedFolderCovers(folders.map((f) => f.id), COMPACT_IMAGE_TIER);

  const dataLoading = foldersLoading || slotsLoading;
  const dataError = foldersError ?? slotsError;

  // Reload on every later focus (the hooks load on mount), so a collection
  // created elsewhere in the meantime is listed.
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      refreshFolders();
      refreshSlots();
    }, [refreshFolders, refreshSlots]),
  );

  // Create Collection (empty state): the shared CreateFolderModal, right
  // here — this screen and its Grail slot stay put. The new collection is
  // then listed; it goes into the slot only once the collector selects it
  // and confirms, like any other.
  const [createOpen, setCreateOpen] = useState(false);
  function handleCollectionCreated() {
    setCreateOpen(false);
    refreshFolders();
  }

  function retryAll() {
    refreshFolders();
    refreshSlots();
  }

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const tileWidth = (windowWidth - HORIZONTAL_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

  // Every folder currently occupying ANY Grail slot — including this
  // exact replace target's current occupant. No `as string` — collection_id
  // is narrowed by the type-guard filter, not cast.
  const assignedElsewhere = useMemo(
    () =>
      new Set(
        grailSlots
          .filter((s) => s.entry_type === 'collection')
          .map((s) => s.collection_id)
          .filter((id): id is string => id !== null),
      ),
    [grailSlots],
  );

  // Same staleness guard as the item picker — clears the selection if the
  // folder disappears or becomes assigned to a different slot while this
  // screen sits open. Applied during render, same as the item picker's.
  if (selectedId && (!folders.some((f) => f.id === selectedId) || assignedElsewhere.has(selectedId))) {
    setSelectedId(null);
  }

  function toggleSelect(id: string) {
    if (assignedElsewhere.has(id)) return;
    setSelectedId((prev) => (prev === id ? null : id));
  }

  function leaveScreen() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function handleConfirm() {
    if (!target || !currentUserId || !selectedId || saving) return;
    setSaving(true);
    try {
      if (target.mode === 'add') {
        const { error: saveError, conflict } = await insertGrailSlot(currentUserId, target.slotIndex, 'collection', selectedId);
        if (saveError) {
          if (conflict === 'duplicate_source') {
            Alert.alert('Already in Grails', 'This collection is already in another Grail slot.');
          } else if (conflict === 'slot_conflict') {
            Alert.alert('Try Again', 'That Grail slot changed. Please try again.');
          } else {
            Alert.alert('Save Failed', 'Something went wrong. Please try again.');
          }
          return;
        }
        // Mark the own-profile cache stale — this Grail slot now shows on
        // Profile's Grails grid. See lib/own-profile-cache.ts's own
        // invalidateOwnProfileCache comment.
        invalidateOwnProfileCache(currentUserId);
        leaveScreen();
        return;
      }

      const { error: saveError, conflict } = await replaceGrailSlot(
        currentUserId,
        {
          slotIndex: target.slotIndex,
          expectedSlotId: target.expectedSlotId,
          expectedEntryType: target.expectedEntryType,
          expectedRefId: target.expectedRefId,
        },
        'collection',
        selectedId,
      );
      if (saveError) {
        if (conflict === 'duplicate_source') {
          Alert.alert('Already in Grails', 'This collection is already in another Grail slot.');
        } else if (conflict === 'slot_conflict') {
          Alert.alert(
            'Try Again',
            'The original Grail slot changed. Please go back and try again.',
            [{ text: 'OK', onPress: leaveScreen }],
          );
        } else {
          Alert.alert('Save Failed', 'Something went wrong. Please try again.');
        }
        return;
      }
      // See the 'add' branch's own comment above.
      invalidateOwnProfileCache(currentUserId);
      leaveScreen();
    } finally {
      setSaving(false);
    }
  }

  const canConfirm =
    selectedId !== null &&
    !saving &&
    !authLoading &&
    !!currentUserId &&
    !dataLoading &&
    !dataError &&
    !assignedElsewhere.has(selectedId);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={[styles.headerTop, { paddingTop: insets.top ? 4 : 10 }]}>
          <BackButton fallbackHref="/" />
          <Text style={styles.headerTitle}>{target?.mode === 'replace' ? 'Replace Collection' : 'Choose Collection'}</Text>
          <TouchableOpacity onPress={handleConfirm} disabled={!canConfirm} hitSlop={12}>
            {saving ? (
              <ActivityIndicator size="small" color={PV2.actionPrimary} />
            ) : (
              <Text style={[styles.headerSave, !canConfirm && styles.headerSaveDisabled]}>Save</Text>
            )}
          </TouchableOpacity>
        </View>

        {!target ? null : authLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={PV2.actionPrimary} />
          </View>
        ) : !currentUserId ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Sign in required</Text>
            <Text style={styles.emptyBody}>You need to be signed in to manage your Grails.</Text>
          </View>
        ) : dataLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={PV2.actionPrimary} />
          </View>
        ) : dataError ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Couldn&apos;t load your collections</Text>
            <TouchableOpacity style={styles.retryButton} onPress={retryAll} activeOpacity={0.8}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : folders.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>No collections yet</Text>
            <Text style={styles.emptyBody}>
              Create a collection, then choose it for this Grail slot. Once you have collections, you can pick any
              of them here.
            </Text>
            <TouchableOpacity
              style={styles.createButton}
              onPress={() => setCreateOpen(true)}
              activeOpacity={0.85}
              accessibilityRole="button"
              testID="grail-pick-collection-create">
              <Text style={styles.createButtonText}>Create Collection</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView contentContainerStyle={[styles.grid, { paddingBottom: bottomPadding }]}>
            <GrailsPublicNote kind="collection" style={styles.publicNote} />
            {folders.map((folder) => {
              const disabled = assignedElsewhere.has(folder.id);
              const selected = selectedId === folder.id;
              const count = itemCounts[folder.id] ?? 0;
              return (
                <View key={folder.id} style={{ width: tileWidth }}>
                  <View style={disabled ? styles.tileDisabled : undefined} pointerEvents={disabled ? 'none' : 'auto'}>
                    <CollectionPreviewCard
                      imageUrl={folderCoverSource(folder)?.uri ?? null}
                      cacheKey={folderCoverSource(folder)?.cacheKey}
                      title={folder.name}
                      subtitle={disabled ? 'In Grails' : `${count} ${count === 1 ? 'item' : 'items'}`}
                      tileWidth={tileWidth}
                      onPress={() => toggleSelect(folder.id)}
                    />
                  </View>
                  {selected && <View style={styles.selectedRing} pointerEvents="none" />}
                </View>
              );
            })}
          </ScrollView>
        )}
        {currentUserId ? (
          <CreateFolderModal
            visible={createOpen}
            userId={currentUserId}
            onClose={() => setCreateOpen(false)}
            onCreated={handleCollectionCreated}
          />
        ) : null}
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  headerSave: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.actionPrimary,
  },
  headerSaveDisabled: {
    color: PV2.textTertiary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 14,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
  },
  // Empty state's Create Collection — the same filled primary button as the
  // Single Item picker's Create New Item.
  createButton: {
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PV2.actionPrimaryFill,
  },
  createButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  retryButton: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: PV2.panel,
    borderWidth: 1,
    borderColor: PV2.panelBorder,
  },
  retryButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  publicNote: {
    width: '100%',
  },
  grid: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: 4,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },
  tileDisabled: {
    opacity: 0.35,
  },
  selectedRing: {
    ...StyleSheet.absoluteFill,
    borderRadius: 12,
    borderWidth: 3,
    borderColor: PV2.actionPrimary,
  },
});
