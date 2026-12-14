import { BoothCardFace } from './booth-card-face';
import type { BoothCardContent } from './cachebooth-content';
import { PagedCarousel } from './paged-carousel';

// Wide banner proportions, as in the reference (about 2.85:1).
const ASPECT = 0.35;

type CardProps = {
  content: BoothCardContent;
  width: number;
  onPress?: () => void;
  accessibilityHint?: string;
};

export function FeaturedCarouselCard({ content, width, onPress, accessibilityHint }: CardProps) {
  return (
    <BoothCardFace
      content={content}
      style={{ width, height: Math.round(width * ASPECT) }}
      titleSize={20}
      onPress={onPress}
      accessibilityHint={accessibilityHint}
    />
  );
}

type CarouselProps = {
  items: BoothCardContent[];
  label: string;
  // When set, every card is pressable and opens its item.
  onPressItem?: (item: BoothCardContent) => void;
  itemAccessibilityHint?: string;
};

// One wide card per page (Selling, Chat Room).
export function FeaturedCarousel({ items, label, onPressItem, itemAccessibilityHint }: CarouselProps) {
  return (
    <PagedCarousel
      items={items}
      keyOf={(item) => item.id}
      accessibilityLabel={label}
      renderItem={(item, width) => (
        <FeaturedCarouselCard
          content={item}
          width={width}
          onPress={onPressItem ? () => onPressItem(item) : undefined}
          accessibilityHint={itemAccessibilityHint}
        />
      )}
    />
  );
}
