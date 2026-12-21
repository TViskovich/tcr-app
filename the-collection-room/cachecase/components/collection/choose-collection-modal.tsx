import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRef, useState } from 'react';

import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CreateFolderModal, type CreatedFolder } from '@/components/collection/create-folder-modal';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useOwnFolders } from '@/hooks/use-own-folders';
import { useSignedFolderCovers } from '@/hooks/use-signed-folder-covers';
import { COMPACT_IMAGE_TIER } from '@/lib/image-tiers';

export type ChosenCollection = { id: string; name: string; is_public: boolean };

type Props = {
  visible: boolean;
  userId: string | undefined;
  // The collection currently chosen on the Add Item form, marked here.
  selectedId: string | null;
  onSelect: (collection: ChosenCollection) => void;
  onClose: () => void;
};

// Add Item's "Collection" picker: every collection the collector owns (any
// level, as Move Item lists them), plus Create Collection. Choosing only
// hands the collection back — nothing is written here; the item is saved
// into it by Add Item's own Save. A collection created here is chosen right
// away (the collector created it for this item); it's created by the same
// CreateFolderModal as everywhere else, at the top level.
export function ChooseCollectionModal({ visible, userId, selectedId, onSelect, onClose }: Props) {
  const { folders, itemCounts, loading, error, refresh } = useOwnFolders(visible ? userId : undefined);
  const { coverSource: folderCoverSource } = useSignedFolderCovers(
    visible ? folders.map((f) => f.id) : [],
    COMPACT_IMAGE_TIER,
  );
  const [creating, setCreating] = useState(false);
  // The collection just created, waiting for the Create sheet to finish
  // closing. Choosing it closes this picker too, and on iOS dismissing the
  // nested sheet and this one in the same update leaves a blank sheet stuck
  // on screen — so on iOS it's chosen from the Create sheet's onDismiss.
  // Android's Modal has no onDismiss, so it's chosen right away there.
  const createdRef = useRef<ChosenCollection | null>(null);

  function chooseCreated() {
    const created = createdRef.current;
    createdRef.current = null;
    if (created) onSelect(created);
  }

  function handleCreated(folder: CreatedFolder) {
    createdRef.current = { id: folder.id, name: folder.name, is_public: folder.is_public };
    setCreating(false);
    if (Platform.OS !== 'ios') chooseCreated();
  }

  const createButton = (
    <TouchableOpacity
      style={styles.createRow}
      onPress={() => setCreating(true)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel="Create Collection"
      testID="choose-collection-create">
      <View style={styles.createIcon}>
        <IconSymbol name="plus" size={20} color={PV2.actionPrimary} />
      </View>
      <Text style={styles.createLabel}>Create Collection</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.modal} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} hitSlop={8} accessibilityRole="button">
            <Text style={styles.cancel}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Choose Collection</Text>
          <View style={styles.headerSpacer} />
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
        ) : folders.length === 0 ? (
          <View style={styles.centerWrap}>
            <Text style={styles.emptyTitle}>No collections yet</Text>
            <Text style={styles.emptyBody}>
              Every item lives in a collection. Create your first one and this item will be saved into it.
            </Text>
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => setCreating(true)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Create Collection"
              testID="choose-collection-create">
              <Text style={styles.primaryButtonText}>Create Collection</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            {createButton}
            {folders.map((folder) => {
              const isSelected = folder.id === selectedId;
              const count = itemCounts[folder.id] ?? 0;
              const cover = folderCoverSource(folder);
              return (
                <TouchableOpacity
                  key={folder.id}
                  style={[styles.row, isSelected && styles.rowSelected]}
                  onPress={() => onSelect({ id: folder.id, name: folder.name, is_public: folder.is_public })}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={isSelected ? `${folder.name}, selected` : folder.name}>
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
                  {isSelected ? <IconSymbol name="checkmark.circle.fill" size={18} color={PV2.actionPrimary} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {userId ? (
          <CreateFolderModal
            visible={creating}
            userId={userId}
            onClose={() => setCreating(false)}
            onCreated={handleCreated}
            onDismiss={chooseCreated}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modal: {
    flex: 1,
    backgroundColor: PV2.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: PV2.dividerColor,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  cancel: {
    fontSize: 16,
    color: PV2.textSecondary,
  },
  headerSpacer: {
    minWidth: 50,
  },
  scroll: {
    flex: 1,
  },
  list: {
    padding: 16,
    gap: 10,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PV2.border,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 10,
  },
  createIcon: {
    width: 44,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PV2.actionPrimarySoft,
  },
  createLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: PV2.actionPrimary,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: PV2.collectorPanelBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: PV2.border,
    borderRadius: 12,
    padding: 10,
  },
  rowSelected: {
    borderColor: PV2.actionPrimary,
  },
  cover: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: PV2.emptyCardBg,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '600',
    color: PV2.textPrimary,
  },
  rowCount: {
    fontSize: 13,
    color: PV2.textSecondary,
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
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
    lineHeight: 20,
    color: PV2.textSecondary,
    textAlign: 'center',
  },
  primaryButton: {
    marginTop: 4,
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: PV2.actionPrimaryFill,
  },
  primaryButtonText: {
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
});
