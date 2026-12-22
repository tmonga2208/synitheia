/**
 * Small settings that belong to this phone and not to the account.
 *
 * Neither call ever rejects: a phone that cannot read a setting uses its default, and one
 * that cannot save it asks again next time.
 *
 * AsyncStorage is imported lazily, as in src/sync/sourcePrefs.ts: it throws under Node at
 * import time.
 */
async function storage() {
  const { default: AsyncStorage } = await import('@react-native-async-storage/async-storage');
  return AsyncStorage;
}

export async function readFromPhone(key: string): Promise<string | null> {
  try {
    return await (await storage()).getItem(key);
  } catch {
    return null;
  }
}

export async function saveOnPhone(key: string, value: string): Promise<void> {
  try {
    await (await storage()).setItem(key, value);
  } catch {
    // It holds until the app closes, and is asked for again after that.
  }
}
