// Pure helpers, no DOM or Bluetooth here.

/** Returns the MAC as AA:BB:CC:DD:EE:FF, or null if the text is not a MAC address. */
export function normalizeMac(text) {
    const hex = String(text ?? '').replace(/[\s:-]/g, '');
    if (!/^[0-9a-fA-F]{12}$/.test(hex)) return null;
    return hex.toUpperCase().match(/../g).join(':');
}

/**
 * True if the data describes a possible 3x3 cube. With a wrong MAC address the
 * decryption yields random bytes, which this check rejects.
 */
export function isValidState(facelets, state) {
    const isPermutation = (list, size) =>
        list?.length === size && new Set(list).size === size && list.every((v) => v >= 0 && v < size);
    if (!isPermutation(state?.CP, 8) || !isPermutation(state?.EP, 12)) return false;
    return [...'URFDLB'].every((face) => [...facelets].filter((c) => c === face).length === 9);
}
