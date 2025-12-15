import { db } from ".";

class GroupRepository {
    private readonly selectFrom = db.selectFrom("group");

    async findAny() {
        return this.selectFrom.selectAll().limit(1).executeTakeFirst();
    }

    async findAll() {
        return this.selectFrom.selectAll().execute();
    }

    async getById(id: string) {
        return db.selectFrom("group").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
    }

    async findAllWithMembershipCounts() {
        return db
            .selectFrom("group as g")
            .leftJoin("user_group_membership as m", "m.groupId", "g.id")
            .select(({ fn }) => ["g.id", "g.name", fn.count<number>("m.id").as("userCount")])
            .groupBy(["g.id", "g.name"])
            .execute();
    }
}

export const groupRepository = new GroupRepository();
