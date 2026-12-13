/**
 * Returns a uniformly distributed integer in the range [0, maxExclusive).
 */
export type RandomInt = (maxExclusive: number) => number;

export const MIN_PARTICIPANTS = 3;

export type Assignment<T> = { giver: T; recipient: T };

/**
 * Draws Secret Santa assignments for the given participants.
 *
 * Uses Sattolo's algorithm, which produces a uniformly random cyclic permutation:
 * every participant gives exactly one gift, receives exactly one gift, nobody draws
 * themselves, and no two participants draw each other.
 *
 * The function is pure apart from the injected random source, so it can be tested
 * deterministically by passing a seeded generator.
 */
export function drawAssignments<T>(participants: readonly T[], randomInt: RandomInt): Assignment<T>[] {
    if (participants.length < MIN_PARTICIPANTS) {
        throw new Error(`At least ${MIN_PARTICIPANTS} participants are required`);
    }
    if (new Set(participants).size !== participants.length) {
        throw new Error("Participants must be unique");
    }

    const order = [...participants];
    for (let i = order.length - 1; i > 0; i--) {
        const j = randomInt(i);
        if (!Number.isInteger(j) || j < 0 || j >= i) {
            throw new Error(`Random source returned ${j}, expected an integer in [0, ${i})`);
        }
        [order[i], order[j]] = [order[j], order[i]];
    }

    // Sattolo's result read as the mapping participants[i] -> order[i] is a single cycle
    return participants.map((giver, index) => ({ giver, recipient: order[index] }));
}
