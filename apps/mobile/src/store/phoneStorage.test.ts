import { beforeEach, describe, expect, it, vi } from 'vitest';

const getItem = vi.fn<(key: string) => Promise<string | null>>();
const setItem = vi.fn<(key: string, value: string) => Promise<void>>();

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem, setItem } }));

const { readFromPhone, saveOnPhone } = await import('./phoneStorage.js');

beforeEach(() => {
  getItem.mockReset().mockResolvedValue(null);
  setItem.mockReset().mockResolvedValue(undefined);
});

describe('what is kept on the phone', () => {
  it('is read back as it was saved', async () => {
    getItem.mockResolvedValue('off');

    await saveOnPhone('synitheia.bill-warnings', 'off');

    expect(setItem).toHaveBeenCalledWith('synitheia.bill-warnings', 'off');
    expect(await readFromPhone('synitheia.bill-warnings')).toBe('off');
  });

  it('is nothing, not an error, when the phone cannot read or save it', async () => {
    getItem.mockRejectedValue(new Error('storage unavailable'));
    setItem.mockRejectedValue(new Error('disk full'));

    expect(await readFromPhone('synitheia.bill-warnings')).toBeNull();
    await expect(saveOnPhone('synitheia.bill-warnings', 'off')).resolves.toBeUndefined();
  });
});
