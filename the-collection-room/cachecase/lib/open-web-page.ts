import { Alert } from 'react-native';

import * as WebBrowser from 'expo-web-browser';

// Opens a cachecase.com page in the in-app browser — the same behavior as
// the Dashboard's own links (expo-web-browser; Done returns to the screen
// the collector left, and they stay signed in). Used by Legal & Policies
// and the Terms / Privacy links on Create Account.
export async function openWebPage(url: string): Promise<void> {
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    Alert.alert('Couldn’t open link', 'Please try again later.');
  }
}
