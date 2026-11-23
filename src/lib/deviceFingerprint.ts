const LOCAL_VOTE_FLAG_KEY = 'scc_device_voted_v1';

function fallbackHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch << 3;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function getDeviceVoteId(): Promise<string> {
  const signals = [
    navigator.userAgent || '',
    navigator.platform || '',
    navigator.language || '',
    String(navigator.hardwareConcurrency || 0),
    String(window.screen?.width || 0),
    String(window.screen?.height || 0),
    String(window.screen?.colorDepth || 0),
    String(Math.round((window.devicePixelRatio || 1) * 100)),
    Intl.DateTimeFormat().resolvedOptions().timeZone || '',
  ].join('|');

  try {
    if (window.crypto?.subtle) {
      const encoded = new TextEncoder().encode(signals);
      const digest = await window.crypto.subtle.digest('SHA-256', encoded);
      const bytes = Array.from(new Uint8Array(digest));
      const hex = bytes
        .slice(0, 16)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `dev_${hex}`;
    }
  } catch {
    // Fall back to deterministic hash
  }

  return `dev_${fallbackHash(signals)}`;
}

export function markLocalDeviceVoted(uid: string): void {
  try {
    window.localStorage.setItem(LOCAL_VOTE_FLAG_KEY, uid);
  } catch {
    // Ignore storage restriction
  }
}

export function getLocalDeviceVotedUid(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_VOTE_FLAG_KEY);
  } catch {
    return null;
  }
}

export function clearLocalDeviceVoted(): void {
  try {
    window.localStorage.removeItem(LOCAL_VOTE_FLAG_KEY);
  } catch {
    // Ignore storage restriction
  }
}
