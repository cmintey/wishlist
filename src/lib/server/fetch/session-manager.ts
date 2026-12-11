import { env } from "$env/dynamic/private";
import { Session } from "impers";

export interface UserSession {
    session: Session;
    createdAt: number;
    requestCount: number;
    consecutiveFailures: number;
}

class SessionManager {
    private sessions = new Map<string, UserSession>();

    private readonly MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

    private readonly MAX_REQUESTS = 10000;

    async getSession(userId: string): Promise<UserSession> {
        let userSession = this.sessions.get(userId);

        if (!userSession) {
            userSession = await this.createSession();
            this.sessions.set(userId, userSession);
            return userSession;
        }

        if (this.shouldRotate(userSession)) {
            await userSession.session.close();

            userSession = await this.createSession();
            this.sessions.set(userId, userSession);
        }

        return userSession;
    }

    private shouldRotate(session: UserSession): boolean {
        const age = Date.now() - session.createdAt;

        return age > this.MAX_AGE_MS || session.requestCount > this.MAX_REQUESTS || session.consecutiveFailures >= 5;
    }

    private async createSession(): Promise<UserSession> {
        const session = new Session({
            impersonate: "chrome",
            timeout: 10,
            proxies: {
                http: env.http_proxy || env.HTTP_PROXY,
                https: env.https_proxy || env.HTTPS_PROXY
            },
            allowRedirects: false
        });

        return {
            session,
            createdAt: Date.now(),
            requestCount: 0,
            consecutiveFailures: 0
        };
    }

    async destroy(userId: string) {
        const userSession = this.sessions.get(userId);

        if (!userSession) return;

        await userSession.session.close();
        this.sessions.delete(userId);
    }
}

export const sessionManager = new SessionManager();
