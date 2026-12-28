import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { itemMatchesSearch, useAllItems } from '@/hooks/use-collection';
import { useOwnFolders } from '@/hooks/use-own-folders';
import { useSignedItemImages } from '@/hooks/use-signed-item-images';
import { addItemsToCollections } from '@/lib/collection-memberships';
import { privacyNoteForAdd } from '@/lib/collection-membership-rules';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';

type Props = {
  visible: boolean;
  currentUserId: string | undefined;
  folderId: string;
  folderName: string;
  // Items already shown in this collection — marked "Added", not selectable.
  existingItemIds: ReadonlySet<string>;
  onClose: () => void;
  // After a confirmed add; added = items newly placed here.
  onAdded: (added: number) => void;
};

const NUM_COLUMNS = 3;

// "Add Existing Items" (inside a collection): choose any of the owner's
// items to ALSO show in this collection. Nothing is moved or copied — each
// item keeps every collection it's already in. Same tile look as the other
// item pickers (post-items-picker.tsx), with search, since this lists the
// owner's whole inventory.
export function AddExistingItemsModal({
  visible,
  currentUserId,
  folderId,
  folderName,
  existingItemIds,
  onClose,
  onAdded,
}: Props) {
  const insets = useSafeAreaInsets();
  const { items, loading, error, refresh } = useAllItems(visible ? currentUserId : undefined);
  // The owner's collections, for the home-collection privacy note.
  const { folders } = useOwnFolders(visible ? currentUserId : undefined);
  const foldersById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // Fresh state every time the sheet opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setSelectedIds([]);
      setQuery('');
    }
  }

  const shown = useMemo(() => items.filter((i) => itemMatchesSearch(i, query)), [items, query]);
  const { urls: signedUrls } = useSignedItemImages(
    shown.map((i) => i.primary_image_id),
    COMPACT_IMAGE_TIER,
  );
  const selectedItems = useMemo(() => items.filter((i) => selectedIds.includes(i.id)), [items, selectedIds]);
  const privacyNote = privacyNoteForAdd(selectedItems, [folderId], foldersById);
  const available = items.filter((i) => !existingItemIds.has(i.id)).length;

  function toggle(id: string) {
    if (existingItemIds.has(id) || savingRef.current) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleAdd() {
    if (!selectedIds.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await addItemsToCollections(selectedIds, [folderId]);
      if (!result.ok) {
        Alert.alert('Couldn’t add', result.message);
        return;
      }
      onAdded(result.count);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const addLabel = selectedIds.length ? `Add (${selectedIds.length})` : 'Add';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={8} style={styles.headerActionBtn} disabled={saving}>
            <Text style={[styles.headerCancel, saving && styles.disabledText]}>Cancel</Text>
          </TouchableOpacity>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>Add Existing Items</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>
              to {folderName}
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleAdd}
            disabled={!selectedIds.length || saving}
            hitSlop={8}
            style={[styles.headerActionBtn, styles.headerActionBtnRight]}
            accessibilityRole="button"
            accessibilityLabel={addLabel}
            testID="add-existing-items-confirm">
            {saving ? (
              <ActivityIndicator size="small" color={PV2.textSecondary} />
            ) : (
              <Text style={[styles.headerAdd, !selectedIds.length && styles.disabledText]}>{addLabel}</Text>
            )}
          </TouchableOpacity>
        </View>

        {loading && !items.length ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={PV2.link} />
          </View>
        ) : error ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Couldn&apos;t load your items</Text>
            <TouchableOpacity style={styles.retryButton} onPress={refresh}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : available === 0 ? (
          <View style={styles.center}>
            <Text style={styles.emptyTitle}>Nothing to add</Text>
            <Text style={styles.emptyBody}>Every item you have is already in this collection.</Text>
          </View>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(i) => i.id}
            numColumns={NUM_COLUMNS}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.gridContent}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View style={styles.listHeader}>
                <View style={styles.searchBox}>
                  <IconSymbol name="magnifyingglass" size={15} color={PV2.textTertiary} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search your items"
                    placeholderTextColor={PV2.textTertiary}
                    style={styles.searchInput}
                    autoCorrect={false}
                    returnKeyType="search"
                    clearButtonMode="while-editing"
                  />
                </View>
                <Text style={styles.hint}>
                  Items stay in their other collections too. Nothing is moved or copied.
                </Text>
                {privacyNote ? (
                  <View style={styles.note} testID="add-existing-privacy-note">
                    <IconSymbol name="lock.fill" size={13} color={PV2.textSecondary} />
                    <Text style={styles.noteText}>{privacyNote}</Text>
                  </View>
                ) : null}
              </View>
            }
            ListEmptyComponent={<Text style={styles.noMatches}>No items match “{query.trim()}”.</Text>}
            renderItem={({ item }) => {
              const isIn = existingItemIds.has(item.id);
              const isSelected = selectedIds.includes(item.id);
              const url = item.primary_image_id ? signedUrls.get(item.primary_image_id) : undefined;
              const label = item.title || item.player || 'Untitled';
              return (
                <Pressable
                  style={styles.cell}
                  onPress={() => toggle(item.id)}
                  disabled={isIn || saving}
                  accessibilityRole="checkbox"
                  accessibilityLabel={isIn ? `${label}, already in this collection` : label}
                  accessibilityState={{ disabled: isIn, checked: isIn || isSelected }}>
                  <View style={[styles.slot, isSelected && styles.slotSelected, isIn && styles.slotDim]}>
                    {url ? (
                      <Image source={{ uri: url }} style={styles.image} contentFit="cover" transition={150} />
                    ) : (
                      <Text style={styles.placeholder} numberOfLines={3}>
                        {label}
                      </Text>
                    )}
                    {isSelected ? (
                      <View style={styles.check}>
                        <IconSymbol name="checkmark" size={13} color="#fff" />
                      </View>
                    ) : null}
                    {isIn ? (
                      <View style={styles.badge} pointerEvents="none">
                        <Text style={styles.badgeText}>Added</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.caption} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PV2.dividerColor,
  },
  headerActionBtn: {
    minHeight: 44,
    minWidth: 64,
    justifyContent: 'center',
  },
  headerActionBtnRight: {
    alignItems: 'flex-end',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: PV2.textSecondary,
    marginTop: 1,
  },
  headerCancel: {
    fontSize: 16,
    color: PV2.textSecondary,
  },
  headerAdd: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.link,
  },
  disabledText: {
    color: PV2.textTertiary,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: PV2.textPrimary,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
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
  listHeader: {
    gap: 10,
    marginBottom: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PV2.border,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 15,
    color: PV2.textPrimary,
  },
  hint: {
    fontSize: 12,
    color: PV2.textSecondary,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PV2.border,
  },
  noteText: {
    flex: 1,
    fontSize: 13,
    color: PV2.textSecondary,
  },
  noMatches: {
    fontSize: 14,
    color: PV2.textSecondary,
    textAlign: 'center',
    marginTop: 24,
  },
  gridContent: {
    padding: 16,
    paddingBottom: 32,
  },
  gridRow: {
    gap: 10,
    marginBottom: 12,
  },
  cell: {
    width: '31%',
    gap: 4,
  },
  slot: {
    aspectRatio: 3 / 4,
    borderRadius: 11,
    overflow: 'hidden',
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotSelected: {
    borderColor: PV2.actionPrimary,
  },
  slotDim: {
    opacity: 0.45,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    fontSize: 12,
    color: PV2.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  caption: {
    fontSize: 11,
    color: PV2.textSecondary,
  },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: PV2.actionPrimaryFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
});
