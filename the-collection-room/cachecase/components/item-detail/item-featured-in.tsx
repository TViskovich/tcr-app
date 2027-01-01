import { Fragment } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useRouter } from 'expo-router';

import { infoCardStyles } from '@/components/item-detail/item-metadata-section';
import { PV2 } from '@/components/profile-v2/profile-v2-theme';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useFolderAncestry } from '@/hooks/use-folder-ancestry';

type Props = {
  // The item's own collection_items.folder_id (its home).
  folderId: string | null | undefined;
  // Every other collection the item is also in (as this viewer can see
  // them). Each gets its own path line under the home's.
  otherFolderIds?: readonly string[];
};

// "Featured In" — the collection path an item lives in, outermost first
// (DC Comics › Absolute Batman), each name opening that collection; then
// one line per other collection the item has been added to. Only
// collections this viewer can see are ever listed (see useFolderAncestry);
// if the item's home collection isn't visible, a muted line replaces its
// links, while an invisible additional collection is simply left out.
// Renders nothing while the home path is loading or if its lookup failed, so
// the page never shows a broken or placeholder link.
//
// Laid out as a metadata cell (blue-tinted) beside Estimated Value. While
// the home path loads only the label shows, so the row doesn't reflow.
export function ItemFeaturedIn({ folderId, otherFolderIds = [] }: Props) {
  const { status, path } = useFolderAncestry(folderId);
  if (status === 'error') return null;

  return (
    <View style={[infoCardStyles.card, styles.wrap]}>
      <Text style={infoCardStyles.label}>Featured In</Text>
      {status !== 'loading' && (
        <View style={styles.lines}>
          {path ? <FeaturedTrail path={path} /> : <Text style={styles.unavailable}>Collection not available</Text>}
          {otherFolderIds
            .filter((otherId) => otherId !== folderId)
            .map((otherId) => (
              <OtherCollectionTrail key={otherId} folderId={otherId} />
            ))}
        </View>
      )}
    </View>
  );
}

function OtherCollectionTrail({ folderId }: { folderId: string }) {
  const { status, path } = useFolderAncestry(folderId);
  if (status !== 'ready' || !path) return null;
  return <FeaturedTrail path={path} />;
}

function FeaturedTrail({ path }: { path: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <View style={styles.trail}>
      {path.map((crumb, index) => (
        <Fragment key={crumb.id}>
          {index > 0 && (
            <IconSymbol name="chevron.right" size={11} color={PV2.textTertiary} style={styles.separator} />
          )}
          <Pressable
            onPress={() =>
              router.push({ pathname: '/collection/[folderId]', params: { folderId: crumb.id, title: crumb.name } })
            }
            hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
            style={({ pressed }) => [styles.crumb, pressed && styles.crumbPressed]}
            accessibilityRole="link"
            accessibilityLabel={`Open collection ${crumb.name}`}>
            {/* Two lines in a half-width cell; longer names truncate. */}
            <Text style={styles.crumbText} numberOfLines={2}>
              {crumb.name}
            </Text>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // A metadata cell, tinted blue: fills its half of the Featured In /
  // Estimated Value row (and stretches to match the taller side).
  wrap: {
    flex: 1,
    backgroundColor: 'rgba(28,58,92,0.30)',
    borderColor: 'rgba(110,170,230,0.38)',
  },
  // Wraps onto further lines for a long or deep path; each name is capped
  // to two lines and truncates within the cell's width.
  lines: {
    gap: 6,
  },
  trail: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 6,
  },
  crumb: {
    flexShrink: 1,
    maxWidth: '100%',
    paddingVertical: 4,
  },
  crumbPressed: {
    opacity: 0.6,
  },
  crumbText: {
    fontSize: 17,
    fontWeight: '700',
    color: PV2.actionPrimary,
  },
  separator: {
    marginHorizontal: 6,
  },
  unavailable: {
    fontSize: 14,
    color: PV2.textTertiary,
  },
});
