// The four walkthrough screens from the design export
// (src/onboarding/steps.tsx): Welcome, Upload anything, Collections and
// Build your showcase. Measurements are the design's Tailwind values in
// points; comments name the class each one comes from.
//
// Changes from the export, as approved: no CC#10 badge (the Registry is off
// for the beta, so its space is left empty), Showcase tiles are separate
// images instead of one flattened picture, and Welcome adds an upper-right
// chip — Skip when shown after a first sign-in, Close in the App Guide replay
// (it was "Log In" while onboarding came before sign-in).
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useEffect, type ReactNode } from 'react';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { trimmedCover } from '@/lib/onboarding/geometry';

import { CowgirlCarousel } from './cowgirl-carousel';
import { GradientText } from './gradient-text';
import type { OnboardingExit } from './onboarding-flow';
import { HoloRing } from './holo-ring';
import { ARTWORK } from './onboarding-artwork';
import { OnboardingButton } from './onboarding-button';
import { ChatIcon, ChevronLeftIcon, HeartIcon, ShareIcon, TagIcon, UserIcon } from './onboarding-icons';
import { Rise, TypedText, useReveal } from './onboarding-motion';
import { FONT, MOTION, OB } from './onboarding-theme';
import { StepLayout, titleStyle } from './step-layout';

type StepNav = { next: () => void; devScrollY?: number | 'max' };

/* ------------------------------------------------------------------ */
/* 0. Welcome                                                          */
/* ------------------------------------------------------------------ */

const WELCOME_GRID = [
  ARTWORK.cardDunk, ARTWORK.cardHoops, ARTWORK.cardBatter,
  ARTWORK.comicBatman, ARTWORK.statueHero, ARTWORK.carousel,
  ARTWORK.sneaker, ARTWORK.minifig, ARTWORK.comicTurtle,
];

export function WelcomeStep({ next, exit }: StepNav & { exit: OnboardingExit }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const tile = (width - 2) / 3; // grid-cols-3 gap-px

  return (
    <View style={styles.fill}>
      <View style={[styles.fill, styles.clip]}>
        <View style={styles.welcomeGrid}>
          {WELCOME_GRID.map((source, i) => (
            <Rise key={i} delay={80 + i * 55} style={[styles.welcomeTile, { width: tile }]}>
              <Image source={source} contentFit="cover" style={styles.fill} accessible={false} />
            </Rise>
          ))}
        </View>
        {/* bg-gradient-to-t from-ink via-ink/90 to-transparent, bottom half */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(7,7,12,0)', 'rgba(7,7,12,0.9)', OB.ink]}
          locations={[0, 0.5, 1]}
          style={styles.welcomeFade}
        />
        <View style={styles.welcomeCopy}>
          <Rise delay={500} style={styles.wordmarkBox}>
            <Image
              source={ARTWORK.wordmark}
              contentFit="contain"
              style={styles.wordmark}
              accessibilityLabel="CacheCase"
              accessibilityRole="image"
            />
          </Rise>
          <Rise delay={560}>
            <GradientText style={styles.tagline} accessibilityRole="header">
              Built for the Collector.
            </GradientText>
          </Rise>
          <Rise delay={620}>
            <Text style={styles.welcomeBody}>
              An app designed to organize your vault, showcase your grails and unite collectors under one home.
            </Text>
          </Rise>
        </View>
      </View>
      {/* px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] */}
      <View style={[styles.welcomeFooter, { paddingBottom: Math.max(20, insets.bottom) }]}>
        <OnboardingButton label="Get started" onPress={next} testID="onboarding-get-started" />
      </View>
      {/* Upper-right chip (approved position): the design's overlay chip
          (bg-black/70 rounded-full px-3 py-1.5) with GhostButton text. */}
      <Pressable
        onPress={exit.onPress}
        accessibilityRole="button"
        accessibilityLabel={exit.label}
        accessibilityHint={exit.hint}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={styles.exitChip}
        testID="onboarding-exit"
      >
        {({ pressed }) => <Text style={[styles.exitLabel, pressed && { color: OB.white }]}>{exit.label}</Text>}
      </Pressable>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Upload anything                                                  */
/* ------------------------------------------------------------------ */

const COWGIRL_DETAILS: [string, string][] = [
  ['Toy Type', 'Other'],
  ['Brand / Manufacturer', 'LEGO'],
  ['Line / Series', 'Series 8'],
  ['Character / Item Name', 'Cowgirl'],
];

export function UploadStep({ next, devScrollY }: StepNav) {
  return (
    <StepLayout
      devScrollY={devScrollY}
      title={
        <GradientText inline style={titleStyle} accessibilityRole="header">
          Upload anything
        </GradientText>
      }
      subtitle="Cards, comics, figures, kicks."
      footer={<OnboardingButton label="Next" onPress={next} testID="onboarding-next" />}
      hero={
        <View style={styles.pb24}>
          <View style={[styles.divider, styles.mx24]} />
          {/* flex items-center gap-3 px-6 py-3 */}
          <View style={styles.ownerRow}>
            <View style={styles.ownerAvatar}>
              <UserIcon size={24} color={OB.mute} />
              <Image source={ARTWORK.uploadProfile} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} />
            </View>
            <Text style={styles.ownerHandle}>@cachecase</Text>
          </View>
          <CowgirlCarousel />
          {/* Condensed replica of the item-detail info block */}
          <View style={styles.mx24}>
            <View style={styles.actionRow} testID="onboarding-action-row">
              {/* The design's CC#10 badge stood here; left out while the Registry is off (approved). */}
              <View />
              <View style={styles.actionIcons} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <TagIcon size={22} color={OB.white90} />
                <ChatIcon size={22} color={OB.white90} />
                <HeartIcon size={22} color={OB.white90} />
                <ShareIcon size={22} color={OB.white90} />
              </View>
            </View>
            <TypedText text="COWGIRL" style={styles.itemTitle} containerStyle={{ marginTop: 10 }} />
            <TypedText text="Series 8" delay={130} style={styles.itemSubtitle} />
            {/* dl mt-3 divide-y divide-line text-base */}
            <View style={{ marginTop: 12 }}>
              {COWGIRL_DETAILS.map(([label, value], index) => (
                <View key={label} style={[styles.detailRow, index > 0 && styles.detailDivider]}>
                  <Text style={styles.detailLabel} numberOfLines={1}>
                    {label}
                  </Text>
                  <TypedText text={value} delay={index * 90} style={styles.detailValue} />
                </View>
              ))}
            </View>
            <View style={{ marginTop: 20 }}>
              <Text style={styles.featuredHeading} accessibilityRole="header">
                Featured in
              </Text>
              <Text style={styles.featuredValue}>Lego</Text>
            </View>
          </View>
        </View>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* 2. Collections                                                      */
/* ------------------------------------------------------------------ */

const GALLERIES = [
  { title: 'Lego', items: [{ source: ARTWORK.galleryLego, alt: 'Holographic Lego Cowgirl minifigure' }], aspect: 367 / 514 },
  {
    title: 'Sports',
    aspect: 369 / 513,
    items: [
      { source: ARTWORK.sportsHoloBatter, alt: 'Baseball batting card' },
      { source: ARTWORK.sportsDunk, alt: 'Basketball dunk card' },
      { source: ARTWORK.sportsDodgers, alt: 'Holographic baseball card' },
    ],
  },
  {
    title: 'Trading Cards',
    aspect: 369 / 513,
    items: [
      { source: ARTWORK.tradingDragon, alt: 'Dragon character card' },
      { source: ARTWORK.tradingFighter, alt: 'Martial artist character card' },
      { source: ARTWORK.tradingPortrait, alt: 'Character portrait card' },
    ],
  },
];

/** `motion-safe:transition-[opacity,scale] duration-350 ease-out`, from 95% / transparent. */
function RevealTile({
  revealed,
  reduced,
  delay,
  style,
  children,
}: {
  revealed: boolean;
  reduced: boolean;
  delay: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const progress = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (revealed && !reduced) {
      progress.set(withDelay(delay, withTiming(1, { duration: 350, easing: MOTION.easeOut })));
    }
  }, [delay, progress, reduced, revealed]);
  const animated = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: 0.95 + 0.05 * progress.get() }],
  }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

function GalleryPreview({ title, items, aspect }: (typeof GALLERIES)[number]) {
  const { ref, onLayout, revealed, reduced } = useReveal(0.15);
  return (
    <View>
      {/* mb-2 flex items-center gap-1.5 text-[17px] font-extrabold */}
      <View style={styles.galleryHeading} accessibilityRole="header" accessible accessibilityLabel={title}>
        <TypedText text={title} style={styles.galleryTitle} />
        <View style={styles.chevronRight}>
          <ChevronLeftIcon size={16} color={OB.mute} />
        </View>
      </View>
      <View ref={ref} onLayout={onLayout} collapsable={false} style={styles.row3}>
        {items.map(({ source, alt }, index) => (
          <RevealTile
            key={alt}
            revealed={revealed}
            reduced={reduced}
            delay={200 + index * 115}
            style={[styles.galleryTile, { aspectRatio: aspect }]}
          >
            <Image source={source} contentFit="cover" style={styles.fill} accessibilityLabel={alt} />
          </RevealTile>
        ))}
      </View>
    </View>
  );
}

export function CollectionsStep({ next, devScrollY }: StepNav) {
  return (
    <StepLayout
      devScrollY={devScrollY}
      title={
        <GradientText inline style={titleStyle} accessibilityRole="header">
          Collections
        </GradientText>
      }
      subtitle="Organize into custom galleries."
      footer={<OnboardingButton label="Next" onPress={next} testID="onboarding-next" />}
      hero={
        <View style={[styles.mx24, styles.pb24]}>
          <View style={styles.divider} />
          {/* mt-4 grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-1.5 — the Profile tab order */}
          <View style={styles.tabs} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {['Collections', 'Items', 'Posts', 'Tagged'].map((label) =>
              label === 'Collections' ? (
                <HoloRing key={label} fill="#24242e" radius={999} style={{ flex: 1.5 }} innerStyle={styles.tabInner}>
                  <Text style={[styles.tabLabel, { color: OB.white }]}>{label}</Text>
                </HoloRing>
              ) : (
                <View key={label} style={[styles.tab, { flex: 1 }]}>
                  <Text style={[styles.tabLabel, { color: OB.mute }]}>{label}</Text>
                </View>
              ),
            )}
          </View>
          <View style={styles.galleries}>
            {GALLERIES.map((gallery) => (
              <GalleryPreview key={gallery.title} {...gallery} />
            ))}
          </View>
        </View>
      }
    />
  );
}

/* ------------------------------------------------------------------ */
/* 3. Build your showcase                                              */
/* ------------------------------------------------------------------ */

/**
 * Rows of the design's 800 × 1304 profile capture: each row's height there,
 * and its tiles. `size` is the file's pixel size; `trim` skips the white
 * frame lines baked into some standalone files (measured 2026-12-18: e.g.
 * minifig.jpg has pure-white lines at rows 18–19 and columns 3–4). The
 * design's flattened capture had none, so the cell starts just past them;
 * the files themselves are untouched.
 */
type ShowcaseTile = {
  source: number;
  alt: string;
  size: { w: number; h: number };
  trim?: { top?: number; left?: number };
};
const SHOWCASE_ROWS: { height: number; tiles: ShowcaseTile[] }[] = [
  {
    height: 373,
    tiles: [
      { source: ARTWORK.comicBatman, alt: 'Batman comic', size: { w: 499, h: 704 }, trim: { top: 13 } },
      { source: ARTWORK.showcaseHoops, alt: 'Basketball dribbling card', size: { w: 266, h: 373 } },
      { source: ARTWORK.minifig, alt: 'Cowgirl minifigure', size: { w: 501, h: 703 }, trim: { top: 20, left: 5 } },
    ],
  },
  {
    height: 372,
    tiles: [
      { source: ARTWORK.tradingDragon, alt: 'Dragon trading card', size: { w: 267, h: 369 } },
      { source: ARTWORK.statueHero, alt: 'Superhero statue', size: { w: 501, h: 704 }, trim: { top: 13, left: 5 } },
      { source: ARTWORK.sportsDunk, alt: 'Basketball dunk card', size: { w: 266, h: 371 } },
    ],
  },
  {
    height: 369,
    tiles: [
      { source: ARTWORK.cardBatter, alt: 'Holographic baseball card', size: { w: 501, h: 700 }, trim: { left: 8 } },
      { source: ARTWORK.carousel, alt: 'Carousel figure', size: { w: 501, h: 704 }, trim: { top: 13, left: 8 } },
      { source: ARTWORK.sportsHoloBatter, alt: 'Baseball batting card', size: { w: 267, h: 371 } },
    ],
  },
];

function ShowcaseRow({ height, tiles, index }: (typeof SHOWCASE_ROWS)[number] & { index: number }) {
  const { width } = useWindowDimensions();
  const { ref, onLayout, revealed, reduced } = useReveal(0.15);
  // px-4 hero, three equal columns, each the design's row proportion.
  const cell = { w: (width - 32) / 3, h: ((width - 32) / 3) * (height / (800 / 3)) };
  return (
    <View ref={ref} onLayout={onLayout} collapsable={false} style={styles.row3}>
      {tiles.map(({ source, alt, size, trim }, column) => (
        <RevealTile
          key={alt}
          revealed={revealed}
          reduced={reduced}
          delay={(index * 3 + column) * 95}
          style={[styles.showcaseTile, { width: cell.w, height: cell.h }]}
        >
          <Image
            source={source}
            contentFit="fill"
            style={[styles.showcaseImage, trimmedCover(size, trim ?? {}, cell)]}
            accessibilityLabel={alt}
          />
        </RevealTile>
      ))}
    </View>
  );
}

export function ShowcaseStep({ onFinish, devScrollY }: { onFinish: () => void; devScrollY?: number | 'max' }) {
  const { width } = useWindowDimensions();
  // text-[clamp(14px,6vw,24px)] leading-none whitespace-nowrap
  const size = Math.min(24, Math.max(14, width * 0.06));
  return (
    <StepLayout
      devScrollY={devScrollY}
      title={
        // The h1 keeps its 28px line box; the smaller title sits on its baseline.
        <View style={styles.showcaseTitleBox}>
          <GradientText
            inline
            numberOfLines={1}
            style={[titleStyle, { fontSize: size, lineHeight: size }]}
            accessibilityRole="header"
          >
            Build your showcase
          </GradientText>
        </View>
      }
      subtitle="Flex your Top 9 grails."
      footer={<OnboardingButton label="Welcome to Cachecase" onPress={onFinish} testID="onboarding-finish" />}
      hero={
        <View style={styles.showcaseHero}>
          <View style={[styles.divider, styles.showcaseDivider]} />
          {/* aspect-[800/190]: the profile header of the design's capture */}
          <Image
            source={ARTWORK.showcaseHeader}
            contentFit="cover"
            style={styles.showcaseHeader}
            accessibilityLabel="@CacheCase profile header with 15 items."
          />
          <View accessibilityLabel="Top 9 showcase">
            {SHOWCASE_ROWS.map((row, index) => (
              <ShowcaseRow key={index} {...row} index={index} />
            ))}
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: 'hidden' },
  mx24: { marginHorizontal: 24 },
  pb24: { paddingBottom: 24 },
  divider: { borderTopWidth: 1, borderTopColor: OB.line },

  // Welcome
  welcomeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 1, backgroundColor: OB.white25 },
  welcomeTile: { aspectRatio: 0.72, overflow: 'hidden', backgroundColor: '#000' },
  welcomeFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '50%' },
  // absolute inset-x-0 bottom-0 px-6 pb-2 text-center
  welcomeCopy: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 24, paddingBottom: 8, alignItems: 'center' },
  wordmarkBox: { width: '100%', maxWidth: 290 },
  wordmark: { width: '100%', aspectRatio: 1474 / 583 },
  // mt-2 text-[26px] leading-tight font-semibold
  tagline: { marginTop: 8, fontFamily: FONT.semibold, fontSize: 26, lineHeight: 32.5, textAlign: 'center' },
  // mx-auto mt-3 max-w-[330px] text-[15px] leading-[1.6] text-mute
  welcomeBody: {
    marginTop: 12,
    maxWidth: 330,
    alignSelf: 'center',
    fontFamily: FONT.regular,
    fontSize: 15,
    lineHeight: 24,
    color: OB.mute,
    textAlign: 'center',
  },
  welcomeFooter: { paddingHorizontal: 24, paddingTop: 24 },
  exitChip: {
    position: 'absolute',
    top: 12,
    right: 12,
    minHeight: 32,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
  },
  // GhostButton text: text-[15px] font-bold text-mute (hover:text-white)
  exitLabel: { fontFamily: FONT.bold, fontSize: 15, lineHeight: 20, color: OB.mute },

  // Upload
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 12 },
  ownerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: OB.panel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerHandle: { fontFamily: FONT.bold, fontSize: 18, lineHeight: 27, color: OB.white },
  actionRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actionIcons: { flexDirection: 'row', gap: 16 },
  // text-[19px] leading-tight font-black
  itemTitle: { fontFamily: FONT.black, fontSize: 19, lineHeight: 23.75, color: OB.white },
  // text-[17px] leading-tight
  itemSubtitle: { fontFamily: FONT.regular, fontSize: 17, lineHeight: 21.25, color: OB.white },
  // grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-3
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 12 },
  detailDivider: { borderTopWidth: 1, borderTopColor: OB.line },
  detailLabel: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 16, lineHeight: 24, color: OB.mute },
  detailValue: { fontFamily: FONT.semibold, fontSize: 16, lineHeight: 24, color: OB.white, textAlign: 'right' },
  // text-sm font-bold tracking-wider text-mute uppercase
  featuredHeading: {
    fontFamily: FONT.bold,
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.7,
    color: OB.mute,
    textTransform: 'uppercase',
  },
  // mt-2 text-base font-semibold text-signal
  featuredValue: { marginTop: 8, fontFamily: FONT.semibold, fontSize: 16, lineHeight: 24, color: OB.signal },

  // Collections
  tabs: { marginTop: 16, flexDirection: 'row', gap: 6 },
  tab: {
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: OB.lineStrong,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabInner: { minHeight: 38, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontFamily: FONT.bold, fontSize: 14, lineHeight: 20 },
  galleries: { marginTop: 16, gap: 16 },
  galleryHeading: { marginBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 6 },
  galleryTitle: { fontFamily: FONT.extrabold, fontSize: 17, lineHeight: 25.5, color: OB.white },
  chevronRight: { transform: [{ rotate: '180deg' }] },
  row3: { flexDirection: 'row' },
  galleryTile: { width: '33.3333%', overflow: 'hidden', backgroundColor: OB.panel },

  // Showcase
  showcaseTitleBox: { height: 28.56, paddingTop: 3.9 },
  showcaseHero: { paddingHorizontal: 16, paddingBottom: 24 },
  showcaseDivider: { marginHorizontal: 8, marginBottom: 12 },
  showcaseHeader: { width: '100%', aspectRatio: 800 / 190 },
  showcaseTile: { overflow: 'hidden', backgroundColor: '#000' },
  showcaseImage: { position: 'absolute' },
});
