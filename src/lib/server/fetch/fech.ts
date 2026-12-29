import { getSafeUrl } from "./safeurl";
import { sessionManager, type UserSession } from "./session-manager";
import { logger } from "../logger";

const MAX_REDIRECTS = 10;

export async function fetch(url: string, acceptLanguage: string | null) {
    return fetchForUser("anonymous", url, acceptLanguage);
}

export async function fetchForUser(userId: string, url: string, acceptLanguage: string | null) {
    const userSession = await sessionManager.getSession(userId);
    logger.debug(userSession, "session");

    return internalFetch(userSession, url, acceptLanguage);
}

async function getUrlOrError(url: string) {
    const safeUrl = await getSafeUrl(url);
    if (safeUrl === null) {
        throw new Error("The resolved IP of the domain is reserved");
    }
    return safeUrl;
}

function resolvePort(url: URL) {
    const defaultPorts = {
        "http:": 80,
        "https:": 443
    };
    const protocol = url.protocol as keyof typeof defaultPorts;
    return url.port || defaultPorts[protocol];
}

async function internalFetch(userSession: UserSession, url: string, acceptLanguage: string | null, redirectCount = 0) {
    try {
        const safeUrl = await getUrlOrError(url);

        const resolveOpt = [safeUrl.url.host, resolvePort(safeUrl.url), safeUrl.ip].join(":");
        logger.debug({ resolveOpt }, "curl resolve");

        const response = await userSession.session.get(safeUrl.url.href, {
            headers: {
                "Accept-Language": acceptLanguage || "en-US,en;q=0.9"
            }
            // curlOptions: {
            //     [CurlOpt.RESOLVE]: resolveOpt
            // }
        });
        userSession.requestCount++;

        if (response.status < 400) {
            userSession.consecutiveFailures = 0;
        } else {
            userSession.consecutiveFailures++;
        }

        if (response.redirectUrl && redirectCount < MAX_REDIRECTS) {
            if (redirectCount >= MAX_REDIRECTS) {
                throw new Error(`Maximum redirects (${MAX_REDIRECTS}) reached.`);
            }
            return await internalFetch(userSession, response.redirectUrl, acceptLanguage, redirectCount + 1);
        }

        return response;
    } catch (err) {
        userSession.consecutiveFailures++;

        logger.error({ err }, "Error fetching url");
        return null;
    }
}
