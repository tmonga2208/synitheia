import { useState } from 'react';

/**
 * What an edit screen opened with.
 *
 * It is found in a list, and saving can take it off that list: a meal moved to another day,
 * an import that is done. The form must hold still while it closes, so the first one found
 * is kept.
 */
export function useOpened<T>(found: T | undefined): T | undefined {
  const [opened, setOpened] = useState(found);
  if (opened === undefined && found !== undefined) setOpened(found);
  return opened;
}
