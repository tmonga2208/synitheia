import { describe, expect, it } from 'vitest';
import { isNewer, readRelease } from './latestVersion.js';

describe('isNewer', () => {
  it('compares each part as a number, not as text', () => {
    expect(isNewer('0.3.2', '0.3.1')).toBe(true);
    expect(isNewer('0.4.0', '0.3.9')).toBe(true);
    expect(isNewer('1.0.0', '0.9.9')).toBe(true);
    expect(isNewer('0.10.0', '0.9.0')).toBe(true);
  });

  it('is false for the same version, an older one, or one it cannot read', () => {
    expect(isNewer('0.3.1', '0.3.1')).toBe(false);
    expect(isNewer('0.3.0', '0.3.1')).toBe(false);
    expect(isNewer('nightly', '0.3.1')).toBe(false);
    expect(isNewer('0.3.2', 'dev')).toBe(false);
  });
});

describe('readRelease', () => {
  it('reads the version out of what GitHub answers', () => {
    expect(readRelease({ tag_name: 'v0.3.2', name: 'Synítheia 0.3.2' })).toBe('0.3.2');
  });

  it('is null for anything else, such as the answer to too many requests', () => {
    expect(readRelease({ message: 'API rate limit exceeded' })).toBeNull();
    expect(readRelease({ tag_name: 'nightly' })).toBeNull();
    expect(readRelease(null)).toBeNull();
    expect(readRelease('v0.3.2')).toBeNull();
  });
});
