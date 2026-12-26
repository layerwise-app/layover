export type RideStop = { slug: string; seconds: number; topicId: string };

/**
 * Puts together 1 to 3 pieces that fit in `minutes`, and never more. Every
 * combination is weighed: a fuller ride is better, and so is a mix of topics.
 * `random` breaks near-ties, so asking again gives a different ride.
 */
export function chooseRide<T extends RideStop>(
  pieces: readonly T[],
  minutes: number,
  read: ReadonlySet<string>,
  random: () => number = Math.random
): T[] {
  const budget = Math.floor(minutes * 60);
  if (!(budget > 0)) return [];
  let pool = pieces.filter(
    (piece) =>
      piece.seconds > 0 && piece.seconds <= budget && !read.has(piece.slug)
  );
  // A very long archive is sampled, so the search stays instant.
  if (pool.length > 60) {
    pool = pool
      .map((piece) => ({ piece, order: random() }))
      .sort((a, b) => a.order - b.order)
      .slice(0, 60)
      .map(({ piece }) => piece);
  }

  let best: T[] = [];
  let bestScore = -Infinity;
  const weigh = (ride: T[], seconds: number) => {
    const topics = new Set(ride.map((piece) => piece.topicId)).size;
    const score = seconds / budget + (topics - 1) * 0.06 + random() * 0.18;
    if (score > bestScore) {
      best = ride;
      bestScore = score;
    }
  };
  for (let i = 0; i < pool.length; i++) {
    const a = pool[i]!;
    weigh([a], a.seconds);
    for (let j = i + 1; j < pool.length; j++) {
      const b = pool[j]!;
      const two = a.seconds + b.seconds;
      if (two > budget) continue;
      weigh([a, b], two);
      for (let k = j + 1; k < pool.length; k++) {
        const c = pool[k]!;
        if (two + c.seconds <= budget) weigh([a, b, c], two + c.seconds);
      }
    }
  }
  return best;
}

export const rideSeconds = (ride: readonly RideStop[]): number =>
  ride.reduce((sum, piece) => sum + piece.seconds, 0);
