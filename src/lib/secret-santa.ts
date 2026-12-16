import { formatNumberAsPrice } from "./price-formatter";

/**
 * Upper limit on how many of a group's earlier draws a new draw can avoid repeating matches from.
 */
export const MAX_AVOID_PREVIOUS_DRAWS = 10;

/**
 * Exchange dates are stored as UTC midnight of the chosen calendar day, so they are
 * formatted in UTC to show the same day in every time zone.
 */
export const formatExchangeDate = (date: Date, locale: string) => {
    return date.toLocaleDateString(locale, { timeZone: "UTC", dateStyle: "long" });
};

export const formatBudget = (
    draw: { budgetValue: number | null; budgetCurrency: string | null },
    locale: string
): string | null => {
    if (draw.budgetValue === null || !draw.budgetCurrency) return null;
    return formatNumberAsPrice(draw.budgetCurrency, draw.budgetValue, locale);
};

type MatchUser = { id: string; name: string; username: string; picture: string | null };

export type SecretSantaParticipation = {
    draw: {
        id: string;
        name: string;
        exchangeDate: Date | null;
        budgetValue: number | null;
        budgetCurrency: string | null;
        group: { id: string; name: string };
    };
} & ({ opened: false; recipient: null } | { opened: true; recipient: MatchUser | null; recipientInGroup: boolean });
