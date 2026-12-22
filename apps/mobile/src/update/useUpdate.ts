import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import { useQuery } from '@tanstack/react-query';
import { APK_DOWNLOAD, RELEASE_PAGE, isNewer, latestVersionQuery } from './latestVersion.js';

interface Update {
  /** This app's own version, "0.3.1". */
  current: string;
  /** The version that is out, when it is newer than this one. */
  newer: string | null;
  /** GitHub answered, and this is the latest. */
  upToDate: boolean;
}

export function useUpdate(): Update {
  const { data: latest } = useQuery(latestVersionQuery);
  const current = Constants.expoConfig?.version ?? '';
  const newer = latest && isNewer(latest, current) ? latest : null;
  return { current, newer, upToDate: Boolean(latest) && newer === null };
}

/** What changed, and on an iPhone also where installing it starts. */
export function openReleasePage(): void {
  void Linking.openURL(RELEASE_PAGE);
}

/** Android can download the app itself; an iPhone cannot install one straight from a link. */
export function getUpdate(): void {
  if (Platform.OS === 'android') void Linking.openURL(APK_DOWNLOAD);
  else openReleasePage();
}
