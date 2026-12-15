/**
 * Returns a uniformly distributed integer in the range [0, maxExclusive).
 */
export type RandomInt = (maxExclusive: number) => number;

export const MIN_PARTICIPANTS = 3;

/**
 * How many unconstrained draws are tried before falling back to an exhaustive search.
 */
const MAX_RANDOM_ATTEMPTS = 1000;

/**
 * Upper bound on the steps of the exhaustive search, so a pathological set of exclusions
 * cannot keep the server busy.
 */
const MAX_SEARCH_STEPS = 1_000_000;

export type Assignment<T> = { giver: T; recipient: T };

export interface DrawOptions<T> {
    /**
     * Returns true when the giver must not draw the recipient.
     */
    isExcluded?: (giver: T, recipient: T) => boolean;
}

/**
 * Thrown when no assignment satisfies the exclusions.
 */
export class NoValidDrawError extends Error {
    constructor() {
        super("No valid draw satisfies the exclusions");
        this.name = "NoValidDrawError";
    }
}

const pick = (randomInt: RandomInt, maxExclusive: number) => {
    const value = randomInt(maxExclusive);
    if (!Number.isInteger(value) || value < 0 || value >= maxExclusive) {
        throw new Error(`Random source returned ${value}, expected an integer in [0, ${maxExclusive})`);
    }
    return value;
};

/**
 * Sattolo's algorithm: a uniformly random cyclic permutation, read as participants[i] -> result[i].
 */
const randomCycle = <T>(participants: readonly T[], randomInt: RandomInt): Assignment<T>[] => {
    const order = [...participants];
    for (let i = order.length - 1; i > 0; i--) {
        const j = pick(randomInt, i);
        [order[i], order[j]] = [order[j], order[i]];
    }
    return participants.map((giver, index) => ({ giver, recipient: order[index] }));
};

const shuffled = <T>(values: readonly T[], randomInt: RandomInt) => {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = pick(randomInt, i + 1);
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
};

/**
 * Depth-first search for a cycle through every participant using only allowed matches,
 * trying candidates in random order. Returns null when no such cycle exists.
 */
const searchCycle = <T>(
    participants: readonly T[],
    isAllowed: (giver: T, recipient: T) => boolean,
    randomInt: RandomInt
): Assignment<T>[] | null => {
    const start = participants[0];
    const path: T[] = [start];
    const visited = new Set<T>([start]);
    let steps = 0;

    const extend = (): boolean => {
        if (++steps > MAX_SEARCH_STEPS) {
            throw new NoValidDrawError();
        }
        const current = path[path.length - 1];
        if (path.length === participants.length) {
            return isAllowed(current, start);
        }
        for (const next of shuffled(participants, randomInt)) {
            if (visited.has(next) || !isAllowed(current, next)) continue;
            path.push(next);
            visited.add(next);
            if (extend()) return true;
            path.pop();
            visited.delete(next);
        }
        return false;
    };

    if (!extend()) {
        return null;
    }
    return path.map((giver, index) => ({ giver, recipient: path[(index + 1) % path.length] }));
};

/**
 * Draws Secret Santa assignments for the given participants.
 *
 * The result is a single cycle: every participant gives exactly one gift, receives exactly one
 * gift, nobody draws themselves, and no two participants draw each other. A giver never draws a
 * recipient for which `isExcluded` returns true.
 *
 * Random cycles are drawn with Sattolo's algorithm until one satisfies the exclusions, which keeps
 * every valid outcome equally likely. When exclusions are so tight that this keeps failing, an
 * exhaustive randomized search either finds a valid cycle (not necessarily with uniform
 * probability) or proves that none exists, in which case {@link NoValidDrawError} is thrown.
 *
 * The function is pure apart from the injected random source, so it can be tested
 * deterministically by passing a seeded generator.
 */
export function drawAssignments<T>(
    participants: readonly T[],
    randomInt: RandomInt,
    options: DrawOptions<T> = {}
): Assignment<T>[] {
    if (participants.length < MIN_PARTICIPANTS) {
        throw new Error(`At least ${MIN_PARTICIPANTS} participants are required`);
    }
    if (new Set(participants).size !== participants.length) {
        throw new Error("Participants must be unique");
    }

    const { isExcluded } = options;
    if (!isExcluded) {
        return randomCycle(participants, randomInt);
    }

    const isAllowed = (giver: T, recipient: T) => giver !== recipient && !isExcluded(giver, recipient);
    for (let attempt = 0; attempt < MAX_RANDOM_ATTEMPTS; attempt++) {
        const assignments = randomCycle(participants, randomInt);
        if (assignments.every(({ giver, recipient }) => isAllowed(giver, recipient))) {
            return assignments;
        }
    }

    const assignments = searchCycle(participants, isAllowed, randomInt);
    if (!assignments) {
        throw new NoValidDrawError();
    }
    return assignments;
}
