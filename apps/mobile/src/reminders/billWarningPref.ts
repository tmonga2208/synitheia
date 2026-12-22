import { readFromPhone, saveOnPhone } from '../store/phoneStorage.js';

/** "Tell me the day before" on Bills. On until it is turned off, on this phone. */
const KEY = 'synitheia.bill-warnings';

export async function billWarningsOn(): Promise<boolean> {
  return (await readFromPhone(KEY)) !== 'off';
}

export async function setBillWarnings(on: boolean): Promise<void> {
  await saveOnPhone(KEY, on ? 'on' : 'off');
}
