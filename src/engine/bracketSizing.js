// bracketSizing.js
// Pure, deterministic math for turning an entrant count into a knockout
// bracket skeleton: bracket size (next power of 2), bye count, and the
// standard tournament seeding order (1v16, 8v9, ... style pairing).

export const ALLOWED_BRACKET_SIZES = [8, 16, 32, 64];

/**
 * Round n up to the next power of two from the allowed set.
 * Throws if n exceeds the largest supported bracket (64).
 */
export function nextPow2(n) {
  for (const size of ALLOWED_BRACKET_SIZES) {
    if (n <= size) return size;
  }
  throw new Error(
    `${n} entrants exceeds the largest supported bracket size (64). Split into groups first.`
  );
}

/**
 * Standard seeding order for a bracket of a given size.
 * Recursively builds the classic 1v16 / 8v9 pairing pattern so that
 * seed 1 and seed 2 can only meet in the final, seeds 1-4 can only meet
 * from the semis onward, etc.
 *
 * Returns an array of length `size` where index = bracket slot (0-based)
 * and value = seed rank (1-based) that belongs in that slot.
 */
export function standardSeedOrder(size) {
  if (size < 2 || (size & (size - 1)) !== 0) {
    throw new Error(`Bracket size must be a power of 2, got ${size}`);
  }
  let seeds = [1, 2];
  while (seeds.length < size) {
    const total = seeds.length * 2;
    const next = [];
    for (const s of seeds) {
      next.push(s);
      next.push(total + 1 - s);
    }
    seeds = next;
  }
  return seeds;
}

/**
 * Given an entrant count, compute the full skeleton for one sport's
 * knockout stage: bracket size, number of byes, and the number of rounds.
 */
export function buildBracketSkeleton(entrantCount) {
  if (entrantCount < 2) {
    throw new Error('Need at least 2 entrants to build a knockout bracket');
  }
  const bracketSize = nextPow2(entrantCount);
  const numByes = bracketSize - entrantCount;
  const numRounds = Math.log2(bracketSize);
  const seedOrder = standardSeedOrder(bracketSize);
  return { entrantCount, bracketSize, numByes, numRounds, seedOrder };
}

/** Human label for a round, counting back from the final. */
export function roundLabel(roundIndex, numRounds) {
  const fromEnd = numRounds - roundIndex; // 1 = final
  if (fromEnd === 1) return 'Final';
  if (fromEnd === 2) return 'Semifinal';
  if (fromEnd === 3) return 'Quarterfinal';
  return `Round ${roundIndex + 1}`;
}
