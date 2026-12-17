// CacheBooth (Community Expansion) — STRUCTURAL UI FOUNDATION ONLY.
//
// Static layout with neutral placeholder cards: no backend, no realtime, no
// chat, streaming, selling or recommendations. Every section takes its
// content from components/cachebooth/cachebooth-content.ts, so real data can
// replace the placeholder arrays there without rebuilding this screen.
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityGrid } from '@/components/cachebooth/activity-card';
import { BoothBannerList } from '@/components/cachebooth/booth-banner';
import { boothPageHref } from '@/components/cachebooth/booth-page/booth-page-content';
import { BoothsSubNav } from '@/components/cachebooth/booths-sub-nav';
import { BulletinCarousel } from '@/components/cachebooth/bulletin-card';
import { CacheBoothHeader } from '@/components/cachebooth/cachebooth-header';
import {
  BOOTHS_TABS,
  CACHEBOOTH_SECTIONS,
  PLACEHOLDER_BULLETIN,
  PLACEHOLDER_CATEGORIES,
  PLACEHOLDER_FOLLOWING_BOOTHS,
  PLACEHOLDER_SELLING,
  PLACEHOLDER_TOP_ACTIVITY,
  type BoothsTab,
  type CacheBoothSection,
} from '@/components/cachebooth/cachebooth-content';
import { CB, CB_SECTION_GAP } from '@/components/cachebooth/cachebooth-theme';
import { CategorySelector } from '@/components/cachebooth/category-selector';
import { CHAT_ROOM_CARDS, CHAT_ROOMS_HUB_HREF } from '@/components/cachebooth/chat-rooms';
import { FeaturedCarousel } from '@/components/cachebooth/featured-carousel-card';
import { SectionHeading } from '@/components/cachebooth/section-heading';
import { SectionNav } from '@/components/cachebooth/section-nav';
import { SectionPlaceholder } from '@/components/cachebooth/section-placeholder';
import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { TAB_BAR_HEIGHT } from '@/lib/tab-visibility-context';

export default function CacheBoothScreen() {
  const insets = useSafeAreaInsets();
  const navbar = useScrollResponsiveNavbar();
  const [section, setSection] = useState<CacheBoothSection>('live');
  const scrollRef = useRef<ScrollView>(null);

  // Each section opens at the top rather than at the previous section's
  // scroll offset.
  const selectSection = (next: CacheBoothSection) => {
    if (next === section) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setSection(next);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        {...navbar}
        contentContainerStyle={{ paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}>
        <CacheBoothHeader />
        <SectionNav items={CACHEBOOTH_SECTIONS} selected={section} onSelect={selectSection} />
        <View style={styles.body}>
          {section === 'live' ? <LiveSection /> : null}
          {section === 'booths' ? <BoothsSection /> : null}
          {section === 'directory' ? <SectionPlaceholder title="Directory" /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function LiveSection() {
  const router = useRouter();
  const [category, setCategory] = useState(PLACEHOLDER_CATEGORIES[0].key);
  return (
    <View style={styles.sections}>
      <View>
        <SectionHeading title="Top Activity" />
        <ActivityGrid items={PLACEHOLDER_TOP_ACTIVITY} />
      </View>
      <View>
        <SectionHeading title="For You" />
        <CategorySelector options={PLACEHOLDER_CATEGORIES} selected={category} onSelect={setCategory} />
      </View>
      <View>
        <SectionHeading title="Selling" />
        <FeaturedCarousel items={PLACEHOLDER_SELLING} label="Selling" />
      </View>
      <View>
        <SectionHeading title="Chat Room" />
        <FeaturedCarousel
          items={CHAT_ROOM_CARDS}
          label="Chat Room"
          onPressItem={() => router.push(CHAT_ROOMS_HUB_HREF)}
          itemAccessibilityHint="Opens Chat Rooms"
        />
      </View>
      <View>
        <SectionHeading title="Bulletin" />
        <BulletinCarousel items={PLACEHOLDER_BULLETIN} />
      </View>
    </View>
  );
}

function BoothsSection() {
  const router = useRouter();
  const [tab, setTab] = useState<BoothsTab>('following');
  return (
    <View>
      <BoothsSubNav items={BOOTHS_TABS} selected={tab} onSelect={setTab} />
      <View style={styles.boothsBody}>
        {tab === 'following' ? <BoothBannerList
            booths={PLACEHOLDER_FOLLOWING_BOOTHS}
            onVisitBooth={(boothId) => router.push(boothPageHref(boothId))}
          /> : null}
        {tab === 'explore' ? <SectionPlaceholder title="Explore" /> : null}
        {tab === 'local' ? <SectionPlaceholder title="Local" /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CB.bg,
  },
  body: {
    marginTop: 20,
  },
  sections: {
    gap: CB_SECTION_GAP,
  },
  boothsBody: {
    marginTop: 14,
  },
});
