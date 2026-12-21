import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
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
import { CollectionSearchBar } from '@/components/collection/collection-search-bar';
import { GrailsPublicNote } from '@/components/profile-v2/grails-public-note';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { BackButton } from '@/components/ui/back-button';
import { itemMatchesSearch, useAllItems } from '@/hooks/use-collection';
import { insertGrailSlot, replaceGrailSlot, useGrailSlots } from '@/hooks/use-grail-slots';
import { useProfileItemSearch } from '@/hooks/use-item-search';
import { useSignedItemImages } from '@/hooks/use-signed-item-images';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import { parseGrailChooserParams, type RawGrailChooserParams } from '@/lib/grail-chooser-target';
import { useAuth } from '@/lib/auth';
import { invalidateOwnProfileCache } from '@/lib/own-profile-cache';
import { useBottomContentPadding } from '@/lib/floating-tab-bar-layout';

const NUM_COLUMNS = 3;
const GRID_GAP = 10;
const HORIZONTAL_PADDING = 16;
// How close (pt) to the end of the grid scrolling must get before the next
// page of search matches is fetched.
const SEARCH_LOAD_MORE_DISTANCE = 600;

// Single-item Grail slot picker — reached only via GrailSlotChooser, which
// forwards target.mode/slotIndex/expected* as route params. This screen
// re-validates every one of them (never trusts the chooser alone) via
// parseGrailChooserParams before anything else runs.
export default function PickGrailItemScreen() {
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

  // Gated on `target` (not just currentUserId) via each hook's own
  // "if (!userId) { ...; return; }" guard — an invalid target, or auth
  // not yet resolved to a real user, makes the argument undefined, so
  // neither query ever fires.
  const {
    items,
    loading: itemsLoading,
    error: itemsError,
    refresh: refreshItems,
  } = useAllItems(target ? currentUserId : undefined);
  const {
    slots: grailSlots,
    loading: slotsLoading,
    error: slotsError,
    refresh: refreshSlots,
  } = useGrailSlots(target ? currentUserId : undefined);

  const dataLoading = itemsLoading || slotsLoading;
  const dataError = itemsError ?? slotsError;
  // One batched call for every item currently rendered in this picker.
  const { urls: signedImageUrls } = useSignedItemImages(items.map((i) => i.primary_image_id), COMPACT_IMAGE_TIER);

  function retryAll() {
    refreshItems();
    refreshSlots();
  }

  // Back from Add Item (Create New Item below): reload, so the new item is
  // listed here for the collector to choose. This screen — and so the
  // Grail slot it was opened for (its route params) — stays underneath
  // Add Item the whole time. Later focuses only; the hooks load on mount.
  const focusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!focusedOnceRef.current) {
        focusedOnceRef.current = true;
        return;
      }
      refreshItems();
      refreshSlots();
    }, [refreshItems, refreshSlots]),
  );

  // Create New Item: Add Item on top of this picker (the collector chooses
  // the item's collection there). Nothing is put in a Grail slot until the
  // collector comes back, selects it here and confirms.
  function openCreateItem() {
    router.push('/item/new');
  }

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Search: the instant local name match plus the database's metadata
  // search over the user's own items (hooks/use-item-search.ts — the same
  // matching as Collection/Profile search). It only narrows what's shown;
  // the selection, the "In Grails" rule and Save are unchanged, and a
  // selected item stays selected while a search hides it.
  const [query, setQuery] = useState('');
  const serverSearch = useProfileItemSearch(target ? currentUserId : undefined, query);
  const shownItems = useMemo(() => {
    const q = query.trim();
    if (!q) return items;
    return items.filter((item) => itemMatchesSearch(item, q) || !!serverSearch.matchIds?.has(item.id));
  }, [items, query, serverSearch.matchIds]);

  function handleGridScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!query.trim()) return;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (contentSize.height - (contentOffset.y + layoutMeasurement.height) < SEARCH_LOAD_MORE_DISTANCE) {
      serverSearch.loadMore();
    }
  }
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const tileWidth = (windowWidth - HORIZONTAL_PADDING * 2 - GRID_GAP * (NUM_COLUMNS - 1)) / NUM_COLUMNS;

  // Every item currently occupying ANY Grail slot — including the one
  // this exact replace target already holds. Covers both "already
  // assigned to a different slot" and "already the current occupant of
  // this slot" with one rule instead of two. No `as string` — item_id is
  // narrowed by the type-guard filter below, not cast.
  const assignedElsewhere = useMemo(
    () =>
      new Set(
        grailSlots
          .filter((s) => s.entry_type === 'item')
          .map((s) => s.item_id)
          .filter((id): id is string => id !== null),
      ),
    [grailSlots],
  );

  // A selection can go stale between being made and being confirmed — the
  // item could vanish from the list (deleted elsewhere) or become
  // assigned to a different slot (a concurrent write) while this screen
  // sits open. Clears it rather than letting Save act on a choice that no
  // longer reflects reality. Applied during render (guarded — once cleared
  // the condition is false) rather than in an effect, so Save is never
  // briefly enabled for a stale choice.
  if (selectedId && (!items.some((i) => i.id === selectedId) || assignedElsewhere.has(selectedId))) {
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
        const { error: saveError, conflict } = await insertGrailSlot(currentUserId, target.slotIndex, 'item', selectedId);
        if (saveError) {
          if (conflict === 'duplicate_source') {
            Alert.alert('Already in Grails', 'This item is already in another Grail slot.');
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

      // target.mode === 'replace' — one conditional UPDATE, no pre-read.
      const { error: saveError, conflict } = await replaceGrailSlot(
        currentUserId,
        {
          slotIndex: target.slotIndex,
          expectedSlotId: target.expectedSlotId,
          expectedEntryType: target.expectedEntryType,
          expectedRefId: target.expectedRefId,
        },
        'item',
        selectedId,
      );
      if (saveError) {
        if (conflict === 'duplicate_source') {
          Alert.alert('Already in Grails', 'This item is already in another Grail slot.');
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
          <Text style={styles.headerTitle}>{target?.mode === 'replace' ? 'Replace Item' : 'Choose Item'}</Text>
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
            <Text style={styles.emptyTitle}>Couldn&apos;t load your collection</Text>
            <TouchableOpacity style={styles.retryButton} onPress={retryAll} activeOpacity={0.8}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>No items yet</Text>
            <Text style={styles.emptyBody}>
              Create your first item, then come back here to choose it for this Grail slot. Once you have items,
              you can pick any of them here.
            </Text>
            <TouchableOpacity
              style={styles.createButton}
              onPress={openCreateItem}
              activeOpacity={0.85}
              accessibilityRole="button"
              testID="grail-pick-item-create">
              <Text style={styles.createButtonText}>Create New Item</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <CollectionSearchBar
              value={query}
              onChange={setQuery}
              placeholder="Search your items"
              style={styles.searchBar}
            />
            <GrailsPublicNote kind="item" style={styles.publicNote} />
            <ScrollView
              contentContainerStyle={[styles.grid, { paddingBottom: bottomPadding }]}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              onScroll={handleGridScroll}
              scrollEventThrottle={64}>
              {!!query.trim() && shownItems.length === 0 && (
                <Text style={styles.searchEmpty}>
                  {serverSearch.searching ? 'Searching…' : 'No items match your search.'}
                </Text>
              )}
              {shownItems.map((item) => {
                const disabled = assignedElsewhere.has(item.id);
                const selected = selectedId === item.id;
                return (
                  <View key={item.id} style={{ width: tileWidth }}>
                    <View style={disabled ? styles.tileDisabled : undefined} pointerEvents={disabled ? 'none' : 'auto'}>
                      <CollectionPreviewCard
                        imageUrl={item.primary_image_id ? (signedImageUrls.get(item.primary_image_id) ?? null) : null}
                        title={item.title}
                        subtitle={disabled ? 'In Grails' : item.brand}
                        tileWidth={tileWidth}
                        onPress={() => toggleSelect(item.id)}
                      />
                    </View>
                    {selected && <View style={styles.selectedRing} pointerEvents="none" />}
                  </View>
                );
              })}
            </ScrollView>
          </>
        )}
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
  // Empty state's Create New Item — the same filled primary button as Add
  // Item's own Choose Collection empty state.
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
  searchBar: {
    marginHorizontal: HORIZONTAL_PADDING,
    marginBottom: 10,
  },
  publicNote: {
    marginHorizontal: HORIZONTAL_PADDING,
    marginBottom: 10,
  },
  searchEmpty: {
    width: '100%',
    paddingVertical: 32,
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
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
