import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Image } from 'expo-image';

type Props = {
  username: string;
  avatarUrl: string | null;
  onPress: () => void;
};

// Instagram-style post header — circular avatar + @username, left-aligned,
// directly above the item's image/carousel in app/item/[id].tsx. Purely an
// identity/navigation row (taps through to the owner's profile — owner-
// aware routing decided by the caller via onPress, same as PostCard's
// onUserPress, since this row is shown to the item's own owner too and
// must not force the public-profile route/chrome onto their own profile);
// carries no edit affordance of its own — the existing owner/edit controls
// elsewhere on the screen are untouched by this row.
export function ItemOwnerRow({ username, avatarUrl, onPress }: Props) {
  return (
    <Pressable
      style={styles.row}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View @${username}'s profile`}>
      <View style={styles.avatar}>
        {avatarUrl ? (
          <Image source={{ uri: avatarUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.avatarPlaceholder]}>
            <Text style={styles.avatarInitial}>{username.charAt(0).toUpperCase()}</Text>
          </View>
        )}
      </View>
      <Text style={styles.username} numberOfLines={1}>
        @{username}
      </Text>
    </Pressable>
  );
}

// The row's fixed height (Item Detail lines its artwork reflection band up
// with the hero below this row).
export const ITEM_OWNER_ROW_HEIGHT = 44;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ITEM_OWNER_ROW_HEIGHT,
    // Matches ItemIdentity's own paddingHorizontal (components/item-detail/
    // item-identity.tsx) — this screen's standard content inset. No
    // vertical padding/margin here — height + alignItems:'center' alone
    // center the avatar/username in the row; any vertical padding on top
    // of a fixed height would just push them off-center again.
    paddingHorizontal: 20,
    gap: 10,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#2A2A2A',
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  username: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
