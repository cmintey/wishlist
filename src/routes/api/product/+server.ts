import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getFormatter } from "$lib/server/i18n";
import { requireLoginOrError } from "$lib/server/auth";
import { scrapeProduct } from "$lib/server/fetch/scrape";

export const GET: RequestHandler = async ({ request, url }) => {
    const user = await requireLoginOrError();
    const $t = await getFormatter();
    const productUrl = url.searchParams.get("url");
    const acceptLanguage = request.headers?.get("accept-language");

    if (!productUrl) {
        error(400, $t("errors.must-specify-url-in-query-parameters"));
    }

    const metadata = await scrapeProduct(user.id, productUrl, acceptLanguage);
    return Response.json(metadata);
};
