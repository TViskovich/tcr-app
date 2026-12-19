// Every image the onboarding walkthrough shows, keyed by its id in
// assets/onboarding/artwork-manifest.json (which records each one's release
// status). Replacing a placeholder = swap the file, keep the id, and update
// its manifest entry. lib/onboarding/artwork-manifest.test.ts keeps the two
// lists identical.
export const ARTWORK = {
  cardDunk: require('@/assets/onboarding/original/card-dunk.jpg'),
  cardHoops: require('@/assets/onboarding/original/card-hoops.jpg'),
  cardBatter: require('@/assets/onboarding/original/card-batter.jpg'),
  comicBatman: require('@/assets/onboarding/original/comic-batman.jpg'),
  statueHero: require('@/assets/onboarding/original/statue-hero.jpg'),
  carousel: require('@/assets/onboarding/original/carousel.jpg'),
  sneaker: require('@/assets/onboarding/original/sneaker.jpg'),
  minifig: require('@/assets/onboarding/original/minifig.jpg'),
  comicTurtle: require('@/assets/onboarding/original/comic-turtle.jpg'),
  wordmark: require('@/assets/onboarding/original/wordmark.png'),
  uploadProfile: require('@/assets/onboarding/original/upload-profile.webp'),
  minifigHero: require('@/assets/onboarding/original/minifig-hero.jpg'),
  cowgirlLasso: require('@/assets/onboarding/original/cowgirl-lasso.jpg'),
  cowgirlCloseup: require('@/assets/onboarding/original/cowgirl-closeup.jpg'),
  galleryLego: require('@/assets/onboarding/original/gallery-lego.webp'),
  sportsHoloBatter: require('@/assets/onboarding/derived/sports-holo-batter.png'),
  sportsDunk: require('@/assets/onboarding/derived/sports-dunk.png'),
  sportsDodgers: require('@/assets/onboarding/derived/sports-dodgers.png'),
  tradingDragon: require('@/assets/onboarding/derived/trading-dragon.png'),
  tradingFighter: require('@/assets/onboarding/derived/trading-fighter.png'),
  tradingPortrait: require('@/assets/onboarding/derived/trading-portrait.png'),
  showcaseHeader: require('@/assets/onboarding/derived/showcase-header.png'),
  showcaseHoops: require('@/assets/onboarding/derived/showcase-hoops.png'),
} as const;

export type ArtworkId = keyof typeof ARTWORK;
