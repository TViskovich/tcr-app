import { StyleSheet, TouchableOpacity, View } from 'react-native';

import { Image } from 'expo-image';

const IcLogo = require('@/assets/icons/ic-logo-transparent.png');

type Props = {
  // Opens the consolidated CacheCase Registry page (app/registry/[id].tsx)
  // when this item is registered, or a short "Not Registered" notice
  // otherwise — see app/item/[id].tsx's handleCacheCaseIdPress. Previously
  // opened a local placeholder bottom sheet (components/item-detail/
  // cachecase-id-sheet.tsx, removed) with no real data; this button now
  // leads to the one real registry screen instead of a second, fake one.
  // Optional: omitted while the Registry is outside the release scope
  // (lib/beta-features.ts), and then nothing is rendered at all.
  onPressCacheCaseId?: () => void;
};

// The row under the item's image. Comment / Like / Tag / Share moved to the
// engagement rail over the image (components/engagement/engagement-rail.tsx,
// wired in app/item/[id].tsx); what remains here is the CacheCase ID button,
// shown only while the Registry is in scope.
export function ItemActionBar({ onPressCacheCaseId }: Props) {
  if (!onPressCacheCaseId) return null;
  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={styles.iconBtn}
        onPress={onPressCacheCaseId}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="CacheCase ID">
        {/* Brand mark, not a tintable glyph — no color prop, kept exactly
            as designed (metallic silver, own transparency). */}
        <Image source={IcLogo} contentFit="contain" style={styles.icLogo} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Matches the 21px height of the surrounding icons; width follows the
  // source PNG's own aspect ratio (563x350) rather than a hand-picked
  // number, so it can't distort. iconBtn's own centering keeps it
  // optically aligned with the rest of the row — same as every other icon.
  icLogo: {
    height: 21,
    aspectRatio: 563 / 350,
  },
});
