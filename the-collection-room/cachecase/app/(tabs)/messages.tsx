import { useCallback, useRef } from 'react';

import { useFocusEffect } from 'expo-router';

import { MessagesInbox } from '@/components/messages/messages-inbox';
import { registerTabReselect, type ScrollToTopHandle } from '@/lib/scroll-to-top';

// The Messages bottom tab — the existing DM inbox, standalone (own safe-area
// top inset + "Messages" title header). Also the target of the own-profile
// "open inbox" link and the conversation header's back fallback. Tapping the
// Messages tab again while here scrolls the inbox back to the top
// (lib/tab-bar-press.ts → requestTabReselect('messages')).
export default function MessagesScreen() {
  const inboxRef = useRef<ScrollToTopHandle>(null);
  useFocusEffect(
    useCallback(
      () =>
        registerTabReselect('messages', () => {
          inboxRef.current?.scrollToTop();
          return true;
        }),
      [],
    ),
  );
  return <MessagesInbox ref={inboxRef} />;
}
