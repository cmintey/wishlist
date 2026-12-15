import { getFormatter } from "$lib/server/i18n";
import { itemEmitter } from "$lib/server/events/emitters";
import { client } from "$lib/server/prisma";
import type { RequestHandler } from "./$types";
import { error } from "@sveltejs/kit";
import { listItemsUpdateSchema } from "$lib/server/validations";
import { ItemEvent } from "$lib/events";
import { requireLoginOrError } from "$lib/server/auth";
import { logger } from "$lib/server/logger";
import { canUserManageList, getById, getSlimItems, type GetItemsOptions } from "$lib/server/list";
import { getConfig } from "$lib/server/config";
import { getActiveMembership } from "$lib/server/group-membership";

export const PATCH: RequestHandler = async ({ request, params }) => {
    const user = await requireLoginOrError();
    const $t = await getFormatter();

    const list = await getById(params.listId);

    if (!list) {
        error(404, $t("errors.list-not-found"));
    }

    if (!canUserManageList(user.id, list)) {
        error(403, $t("errors.not-authorized"));
    }

    const body = (await request.json()) as Record<string, unknown>[];
    const updateData = listItemsUpdateSchema.array().safeParse(body);

    if (updateData.error) {
        error(422, $t("errors.one-or-more-items-missing-an-id"));
    }

    try {
        await client.$transaction(
            updateData.data.map((d) => {
                return client.listItem.update({
                    where: {
                        listId_itemId: {
                            listId: params.listId,
                            itemId: d.itemId
                        }
                    },
                    data: {
                        displayOrder: d.displayOrder
                    }
                });
            })
        );

        itemEmitter.emit(ItemEvent.ITEMS_UPDATE, { listId: list.id });

        return new Response(null, { status: 200 });
    } catch (err) {
        logger.error({ err }, "Error patching list items");
        error(404, $t("errors.item-not-found"));
    }
};

export const GET: RequestHandler = async ({ url, params }) => {
    const user = await requireLoginOrError();
    const $t = await getFormatter();

    const group = await getActiveMembership(user);
    const config = await getConfig(group.id);

    const list = await client.list.findUnique({
        where: {
            id: params.listId
        },
        select: {
            id: true,
            ownerId: true,
            allowSelfClaims: true,
            managers: {
                select: {
                    id: true
                }
            }
        }
    });

    if (!list) {
        return error(404, $t("errors.list-not-found"));
    }

    const name = url.searchParams.get("name") || undefined;

    const options: GetItemsOptions = {
        filter: null,
        sort: null,
        sortDir: null,
        suggestionMethod: config.suggestions.method,
        listOwnerId: list.ownerId,
        loggedInUserId: user.id,
        isSelfClaimable: list.allowSelfClaims,
        listManagers: new Set(list.managers.map(({ id }) => id))
    };
    const items = await getSlimItems(params.listId, options, name).then((items) =>
        items.map((item) => ({ id: item.id, name: item.name, displayOrder: item.lists[0].displayOrder }))
    );
    return Response.json(items);
};
