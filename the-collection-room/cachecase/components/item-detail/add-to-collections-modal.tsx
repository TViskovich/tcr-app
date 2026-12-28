import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';

import { collectionPickerStyles as styles } from '@/components/item-detail/move-item-modal';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useOwnFolders } from '@/hooks/use-own-folders';
import { useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
import { addItemsToCollections } from '@/lib/collection-memberships';
import { type ItemPrivacy, privacyNoteForAdd } from '@/lib/collection-membership-rules';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';
import type { Folder } from '@/types';

type Props = {
  visible: boolean;
  currentUserId: string | undefined;
  // The items to add (the caller's own). Their privacy and home decide the
  // "stays private" note.
  items: ItemPrivacy[];
  // Collections that already contain every one of these items: shown
  // ticked and locked, so nothing is added twice. (The server also skips
  // anything already there.)
  alreadyInFolderIds: string[];
  onClose: () => void;
  // After a confirmed add. added = placements created; names = the chosen
  // collections; folderIds = the same, for cache/cover invalidation.
  onAdded: (added: number, folderNames: string[], folderIds: string[]) => void;
};

// "Add to Collections" — places items in more of the owner's collections
// without moving or copying them. Same list, rows and covers as
// MoveItemModal (one picker design), but multi-select with an Add button,
// because adding never takes an item out of anywhere.
export function AddToCollectionsModal({ visible, currentUserId, items, alreadyInFolderIds, onClose, onAdded }: Props) {
  const { folders, itemCounts, loading, error, refresh } = useOwnFolders(visible ? currentUserId : undefined);
  const { coverSource: folderCoverSource } = useSignedFolderCovers(
    visible ? folders.map((f) => f.id) : [],
    COMPACT_IMAGE_TIER,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // Fresh selection every time the sheet opens (same pattern as the other
  // pickers), cleared during render so a reopen never flashes the old one.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setSelected([]);
  }

  const already = useMemo(() => new Set(alreadyInFolderIds), [alreadyInFolderIds]);
  const foldersById = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const privacyNote = privacyNoteForAdd(items, selected, foldersById);
  const title = items.length === 1 ? 'Add to Collections' : `Add ${items.length} Items to Collections`;

  function toggle(folder: Folder) {
    if (already.has(folder.id) || savingRef.current) return;
    setSelected((prev) => (prev.includes(folder.id) ? prev.filter((id) => id !== folder.id) : [...prev, folder.id]));
  }

  async function handleAdd() {
    if (!selected.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await addItemsToCollections(
        items.map((i) => i.id),
        selected,
      );
      if (!result.ok) {
        Alert.alert('Couldn’t add', result.message);
        return;
      }
      const names = selected.map((id) => foldersById.get(id)?.name ?? 'collection');
      onAdded(result.count, names, selected);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const addLabel = selected.length ? `Add (${selected.length})` : 'Add';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={8} disabled={saving}>
            <Text style={[styles.cancel, saving && styles.cancelDisabled]}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <TouchableOpacity
            onPress={handleAdd}
            hitSlop={8}
            disabled={!selected.length || saving}
            style={styles.headerSpacer}
            accessibilityRole="button"
            accessibilityLabel={addLabel}
            testID="add-to-collections-confirm">
            {saving ? (
              <ActivityIndicator size="small" color={PV2.textSecondary} />
            ) : (
              <Text style={[local.add, !selected.length && local.addDisabled]}>{addLabel}</Text>
            )}
          </TouchableOpacity>
        </View>

        {loading ? (
          <View style={styles.centerWrap}>
            <ActivityIndicator size="large" color={PV2.actionPrimary} />
          </View>
        ) : error ? (
          <View style={styles.centerWrap}>
            <Text style={styles.emptyTitle}>Couldn&apos;t load your collections</Text>
            <TouchableOpacity style={styles.retryButton} onPress={refresh} activeOpacity={0.8}>
              <Text style={styles.retryButtonText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : folders.length <= already.size ? (
          <View style={styles.centerWrap}>
            <Text style={styles.emptyTitle}>Already in every collection</Text>
            <Text style={styles.emptyBody}>Create another collection first to add this to it.</Text>
          </View>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            <Text style={local.hint}>
              {items.length === 1 ? 'The item' : 'The items'} will also appear in each collection you choose. Nothing
              is moved or copied — edits show up everywhere.
            </Text>
            {privacyNote ? (
              <View style={local.note} testID="add-to-collections-privacy-note">
                <IconSymbol name="lock.fill" size={13} color={PV2.textSecondary} />
                <Text style={local.noteText}>{privacyNote}</Text>
              </View>
            ) : null}
            {folders.map((folder) => {
              const isIn = already.has(folder.id);
              const isSelected = selected.includes(folder.id);
              const count = itemCounts[folder.id] ?? 0;
              const cover = folderCoverSource(folder);
              return (
                <TouchableOpacity
                  key={folder.id}
                  style={[styles.row, (isIn || isSelected) && styles.rowCurrent, isSelected && local.rowSelected]}
                  onPress={() => toggle(folder)}
                  disabled={isIn || saving}
                  activeOpacity={0.7}
                  accessibilityRole="checkbox"
                  accessibilityState={{ disabled: isIn || saving, checked: isIn || isSelected }}
                  accessibilityLabel={isIn ? `${folder.name}, already added` : folder.name}>
                  <View style={styles.cover}>
                    {cover ? <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
                  </View>
                  <View style={styles.rowText}>
                    <Text style={styles.rowName} numberOfLines={1}>
                      {folder.name}
                    </Text>
                    <Text style={styles.rowCount}>
                      {count} {count === 1 ? 'item' : 'items'}
                      {folder.is_public ? '' : ' · Private'}
                    </Text>
                  </View>
                  {isIn ? (
                    <View style={styles.currentBadge}>
                      <IconSymbol name="checkmark.circle.fill" size={15} color={PV2.actionPrimary} />
                      <Text style={styles.currentBadgeText}>Added</Text>
                    </View>
                  ) : (
                    <IconSymbol
                      name={isSelected ? 'checkmark.circle.fill' : 'circle'}
                      size={22}
                      color={isSelected ? PV2.actionPrimary : PV2.textTertiary}
                    />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const local = StyleSheet.create({
  add: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.link,
    textAlign: 'right',
  },
  addDisabled: {
    color: PV2.textTertiary,
  },
  rowSelected: {
    opacity: 1,
  },
  hint: {
    fontSize: 13,
    color: PV2.textSecondary,
    marginBottom: 2,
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
});
