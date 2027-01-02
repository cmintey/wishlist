import { error } from "@sveltejs/kit";
import { getFormatter } from "../i18n";
import { fetchForUser } from "./fech";
import metascraper, { type Metadata } from "metascraper";
import metascraperTitle from "metascraper-title";
import metascraperImage from "metascraper-image";
import ecommerce from "@cmintey/metascraper-ecommerce";
import { logger } from "../logger";

const scraper = metascraper([ecommerce(), metascraperTitle(), metascraperImage()]);

export async function scrapeProduct(userId: string, url: string, acceptLanguage: string | null) {
    const $t = await getFormatter();

    const response = await fetchForUser(userId, url, acceptLanguage);
    if (response === null) {
        error(424, $t("errors.product-information-not-available"));
    }

    const html = await response.aContent().then((content) => content.toString());

    if (!response.ok) {
        logger.warn(
            {
                status: response.status,
                url,
                resolvedUrl: response.url,
                bodyLength: html.length,
                headers: response.headers
            },
            "Recieved not OK response while scraping"
        );
        error(424, $t("errors.product-information-not-available"));
    }

    const metadata = await scraper({ url: response.url, html });
    logger.debug(
        {
            status: response.status,
            url,
            resolvedUrl: response.url,
            bodyLength: html.length,
            metadata
        },
        "Scraped product URL"
    );

    if (!hasUsableMetadata(metadata)) {
        logger.warn(
            {
                status: response.status,
                url,
                resolvedUrl: response.url,
                bodyLength: html.length,
                metadata
            },
            "No usable metadata available"
        );
        error(424, $t("errors.product-information-not-available"));
    }

    return metadata;
}

function hasUsableMetadata(metadata: Metadata & { name?: string | null }) {
    if (metadata.title && isChallenge(metadata.title)) {
        return false;
    }
    return metadata.name || metadata.title || metadata.price || metadata.image;
}

function isChallenge(title: string) {
    const challengeTitles = ["access denied", "verify"];
    const lowercaseTitle = title.toLowerCase();
    return challengeTitles.some((chal) => lowercaseTitle.includes(chal));
}
