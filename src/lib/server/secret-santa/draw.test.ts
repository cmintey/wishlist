import { describe, expect, it } from "vitest";
import { drawAssignments, MIN_PARTICIPANTS, type Assignment, type RandomInt } from "./draw";

// Small deterministic PRNG (mulberry32) so failures are reproducible from the seed
function seededRandomInt(seed: number): RandomInt {
    let state = seed >>> 0;
    return (maxExclusive) => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        const float = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        return Math.floor(float * maxExclusive);
    };
}

function participants(count: number) {
    return Array.from({ length: count }, (_, i) => `user-${i}`);
}

function expectValidDerangement<T>(input: T[], result: Assignment<T>[]) {
    expect(result).toHaveLength(input.length);
    for (const { giver, recipient } of result) {
        expect(recipient).not.toBe(giver);
    }
    expect(new Set(result.map(({ giver }) => giver))).toEqual(new Set(input));
    expect(new Set(result.map(({ recipient }) => recipient))).toEqual(new Set(input));
}

describe("drawAssignments", () => {
    it("never assigns a participant to themselves and gives and receives exactly once per participant", () => {
        const input = participants(10);
        const result = drawAssignments(input, seededRandomInt(2));
        expectValidDerangement(input, result);
    });

    it("works with the minimum number of participants", () => {
        const input = participants(MIN_PARTICIPANTS);
        const result = drawAssignments(input, seededRandomInt(3));
        expectValidDerangement(input, result);
    });

    it("rejects fewer than the minimum number of participants", () => {
        expect(() => drawAssignments([], seededRandomInt(4))).toThrow();
        expect(() => drawAssignments(participants(1), seededRandomInt(4))).toThrow();
        expect(() => drawAssignments(participants(MIN_PARTICIPANTS - 1), seededRandomInt(4))).toThrow();
    });

    it("rejects duplicate participants", () => {
        expect(() => drawAssignments(["a", "b", "b"], seededRandomInt(5))).toThrow();
    });

    it("rejects a random source that returns values out of range", () => {
        expect(() => drawAssignments(participants(5), (max) => max)).toThrow();
        expect(() => drawAssignments(participants(5), () => -1)).toThrow();
        expect(() => drawAssignments(participants(5), () => 0.5)).toThrow();
    });

    it("does not modify the input array", () => {
        const input = participants(6);
        const copy = [...input];
        drawAssignments(input, seededRandomInt(6));
        expect(input).toEqual(copy);
    });

    it("produces a valid single-cycle derangement across many seeds and sizes", () => {
        for (let seed = 0; seed < 2000; seed++) {
            const size = MIN_PARTICIPANTS + (seed % 20);
            const input = participants(size);
            const result = drawAssignments(input, seededRandomInt(seed));
            expectValidDerangement(input, result);

            // Following recipients from any participant visits everybody before returning
            const recipientOf = new Map(result.map(({ giver, recipient }) => [giver, recipient]));
            let current = input[0];
            for (let step = 1; step < size; step++) {
                current = recipientOf.get(current)!;
                expect(current).not.toBe(input[0]);
            }
            expect(recipientOf.get(current)).toBe(input[0]);
        }
    });

    it("can produce every possible cycle for a small group", () => {
        // For 4 participants there are (4-1)! = 6 distinct cycles
        const seen = new Set<string>();
        for (let seed = 0; seed < 500; seed++) {
            const result = drawAssignments(participants(4), seededRandomInt(seed));
            const pairs = result
                .map(({ giver, recipient }) => `${giver}>${recipient}`)
                .toSorted()
                .join(",");
            seen.add(pairs);
        }
        expect(seen.size).toBe(6);
    });
});
