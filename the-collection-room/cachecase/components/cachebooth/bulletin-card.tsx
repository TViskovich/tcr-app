import { BoothCardFace } from './booth-card-face';
import type { BoothCardContent } from './cachebooth-content';
import { PagedCarousel } from './paged-carousel';

// Slightly landscape tiles, as in the reference (about 1.4:1).
const ASPECT = 0.72;

export function BulletinCard({ content, width }: { content: BoothCardContent; width: number }) {
  return <BoothCardFace content={content} style={{ width, height: Math.round(width * ASPECT) }} titleSize={16} />;
}

// Two cards per page.
export function BulletinCarousel({ items }: { items: BoothCardContent[] }) {
  return (
    <PagedCarousel
      items={items}
      perPage={2}
      keyOf={(item) => item.id}
      accessibilityLabel="Bulletin"
      renderItem={(item, width) => <BulletinCard content={item} width={width} />}
    />
  );
}
