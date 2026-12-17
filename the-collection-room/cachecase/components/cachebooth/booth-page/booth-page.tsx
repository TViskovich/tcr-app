// Individual booth page layout (Community Expansion) — FRONTEND SKELETON.
//
// Renders any BoothPageContent (booth-page-content.ts), so each booth gets the
// same page with its own fixture data, and real data can replace the fixtures
// without layout changes. Only the back arrow is interactive: Read more, the
// tabs, section headings, cards, banners and directory entries are display
// only.
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useScrollResponsiveNavbar } from '@/hooks/use-scroll-responsive-navbar';
import { useBottomContentPadding } from '@/lib/floating-tab-bar-layout';

import { BoothDirectory } from '../booth-directory';
import { CB, CB_FONT, CB_GUTTER } from '../cachebooth-theme';
import { FeatureBannerImage } from './feature-banner';
import { FeaturedPostCard } from './featured-post-card';
import { BoothIdentitySection } from './booth-identity';
import { BOOTH_PAGE_TABS, type BoothPageContent } from './booth-page-content';
import { BoothPageHeader } from './booth-page-header';
import { BoothPageTabs } from './booth-page-tabs';
import { PortraitCardRow } from './portrait-card-row';

const SECTION_GAP = 32;

export function BoothPage({ booth }: { booth: BoothPageContent }) {
  const navbar = useScrollResponsiveNavbar();
  const bottomPadding = useBottomContentPadding({ gap: 24 });

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <BoothPageHeader />
      <ScrollView
        {...navbar}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}
        showsVerticalScrollIndicator={false}>
        <BoothIdentitySection identity={booth.identity} />

        {booth.featured.length > 0 ? (
          <View style={styles.section}>
            <BoothSectionHeading title="Featured" />
            <View style={styles.stack}>
              {booth.featured.map((post) => (
                <FeaturedPostCard key={post.id} post={post} />
              ))}
            </View>
          </View>
        ) : null}

        <View style={styles.tabs}>
          <BoothPageTabs items={BOOTH_PAGE_TABS} selected="booth" />
        </View>

        <View style={styles.section}>
          <BoothSectionHeading title="Showcase" more />
          <PortraitCardRow label="Showcase" items={booth.showcase} />
        </View>

        <View style={styles.section}>
          <BoothSectionHeading title="Collections" more />
          <PortraitCardRow
            label="Collections"
            items={booth.collections.map((c) => ({ id: c.id, title: c.title, caption: c.itemCountLabel, image: c.image }))}
          />
        </View>

        {booth.banners.map((banner) => (
          <View key={banner.key} style={styles.section}>
            <BoothSectionHeading title={banner.title} more />
            <FeatureBannerImage banner={banner} />
          </View>
        ))}

        <View style={[styles.section, styles.directory]}>
          <BoothDirectory content={booth.directory} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// Condensed section heading; `more` adds the › that will lead to the full
// section later. Display only.
function BoothSectionHeading({ title, more }: { title: string; more?: boolean }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {more ? `${title} ›` : title}
    </Text>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CB.bg,
  },
  content: {
    paddingTop: 6,
  },
  section: {
    marginTop: SECTION_GAP,
  },
  stack: {
    gap: 12,
  },
  tabs: {
    marginTop: 22,
  },
  heading: {
    color: CB.textPrimary,
    fontSize: 28,
    lineHeight: 34,
    paddingHorizontal: CB_GUTTER,
    marginBottom: 12,
    ...CB_FONT.condensedBold,
  },
  directory: {
    paddingHorizontal: CB_GUTTER,
  },
});
