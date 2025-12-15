import { createId } from "@paralleldrive/cuid2";
import { db, type NewPasswordReset, type PasswordResetUpdate } from ".";
import { hashToken } from "../token";

class PasswordResetRepository {
    async findByToken(token: string) {
        const hashedToken = hashToken(token);
        return db.selectFrom("password_resets").selectAll().where("hashedToken", "=", hashedToken).executeTakeFirst();
    }

    async update(id: string, data: PasswordResetUpdate) {
        return db.updateTable("password_resets").set(data).where("id", "=", id).execute();
    }

    async create(data: Omit<NewPasswordReset, "id">) {
        return db
            .insertInto("password_resets")
            .values({
                id: createId(),
                ...data
            })
            .execute();
    }
}

export const passwordResetRepository = new PasswordResetRepository();
