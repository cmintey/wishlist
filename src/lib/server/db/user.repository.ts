import { createId } from "@paralleldrive/cuid2";
import { db } from ".";
import type { DB, NewUser, UserUpdate } from "./types";
import type { SelectType } from "kysely";

class UserRepository {
    private readonly selectFrom = db.selectFrom("user");

    async update(id: string, user: UserUpdate) {
        return db.updateTable("user").set(user).where("id", "=", id).executeTakeFirst();
    }

    async create(user: Omit<NewUser, "id">) {
        const id = createId();
        return db
            .insertInto("user")
            .values({ id, ...user })
            .returningAll()
            .executeTakeFirstOrThrow();
    }

    async findByUsername(username: string) {
        return this.selectFrom.select("id").where("username", "=", username).executeTakeFirst();
    }

    async findById(id: string) {
        return db
            .selectFrom("user")
            .select(["id", "username", "email", "name", "roleId", "picture", "oauthId", "preferredLanguage"])
            .where("id", "=", id)
            .executeTakeFirst();
    }

    async findBy<C extends keyof DB["user"] & string, V extends SelectType<DB["user"][C]>>(c: C, v: V) {
        const { ref } = db.dynamic;

        return await db
            .selectFrom("user")
            .select(["id", "username", "email", "name", "roleId", "picture", "oauthId", "preferredLanguage"])
            .where(ref(c), "=", v)
            .executeTakeFirstOrThrow();
    }

    async findHashedPasswordByUsername(username: string) {
        return db
            .selectFrom("user")
            .select(["id", "hashedPassword"])
            .where("username", "=", username)
            .executeTakeFirst();
    }

    async count() {
        return this.selectFrom
            .select(({ fn }) => fn.countAll<number>().as("count"))
            .executeTakeFirst()
            .then((res) => res?.count || 0);
    }
}

export const userRepository = new UserRepository();
