import { env } from "$env/dynamic/public";
import type { ItemPrice } from "$lib/generated/prisma/client";
import { getNumberFormatter } from "svelte-i18n";
import { defaultLang, getLocale } from "./i18n";
import { browser } from "$app/environment";

type ItemWithPrice = {
    price?: string | null;
    itemPrice?: ItemPrice | null;
};

export type LocaleConfig = {
    currencySymbol: string;
    groupSeparator: string;
    decimalSeparator: string;
    prefix: string;
    suffix: string;
};

const getMaximumFractionDigits = (currency: string, locale?: string) => {
    return getFormatter(currency, locale).resolvedOptions().maximumFractionDigits || 2;
};

export const getDefaultCurrency = () => {
    if (!env.PUBLIC_DEFAULT_CURRENCY) {
        return "USD";
    }
    try {
        new Intl.NumberFormat("en-US", { currency: env.PUBLIC_DEFAULT_CURRENCY });
    } catch {
        console.warn("Invalid currency: ", env.PUBLIC_DEFAULT_CURRENCY);
        return "USD";
    }
    return env.PUBLIC_DEFAULT_CURRENCY;
};

export const getFormatter = (currency: string | null, locale?: string) => {
    return getNumberFormatter({
        locale: locale ?? (browser ? getLocale() : defaultLang.code),
        style: "currency",
        currency: currency || getDefaultCurrency(),
        currencyDisplay: "narrowSymbol"
    });
};

export const formatPrice = (item: ItemWithPrice, locale?: string) => {
    if (!item.itemPrice) {
        return item.price;
    }

    return formatNumberAsPrice(item.itemPrice.currency, item.itemPrice.value, locale);
};

export const formatNumberAsPrice = (currency: string, price: number, locale?: string) => {
    const formatter = getFormatter(currency, locale);
    const maxFracDigits = getMaximumFractionDigits(currency, locale);

    const value = price / Math.pow(10, maxFracDigits);
    return formatter.format(value);
};

export const getPriceValue = (item: ItemWithPrice, locale?: string) => {
    if (!item.itemPrice) {
        return null;
    }
    const maxFracDigits = getMaximumFractionDigits(item.itemPrice.currency, locale);
    return item.itemPrice.value / Math.pow(10, maxFracDigits);
};

export const getMinorUnits = (value: number, currency: string, locale?: string) => {
    const maxFracDigits = getMaximumFractionDigits(currency, locale);
    // Round, since floating point error can leave a fraction which is lost when saved as an integer
    return Math.round(value * Math.pow(10, maxFracDigits));
};

const defaultConfig: LocaleConfig = {
    currencySymbol: "",
    groupSeparator: "",
    decimalSeparator: "",
    prefix: "",
    suffix: ""
};

export const getLocaleConfig = (formatter: Intl.NumberFormat) => {
    return formatter.formatToParts(1000.1).reduce((prev, curr, i): LocaleConfig => {
        if (curr.type === "currency") {
            if (i === 0) {
                return { ...prev, currencySymbol: curr.value, prefix: curr.value };
            } else {
                return { ...prev, currencySymbol: curr.value, suffix: curr.value };
            }
        }
        if (curr.type === "group") {
            return { ...prev, groupSeparator: curr.value };
        }
        if (curr.type === "decimal") {
            return { ...prev, decimalSeparator: curr.value };
        }

        return prev;
    }, defaultConfig);
};
