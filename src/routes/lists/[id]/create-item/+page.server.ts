import { error, fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { client } from "$lib/server/prisma";
import { getConfig } from "$lib/server/config";
import { getActiveMembership } from "$lib/server/group-membership";
import { createImage, isValidImage } from "$lib/server/image-util";
import { itemEmitter } from "$lib/server/events/emitters";
import { getMinorUnits } from "$lib/price-formatter";
import { getFormatter, getLocale } from "$lib/server/i18n";
import { getAvailableLists, getById, getNextDisplayOrderForLists } from "$lib/server/list";
import { ItemEvent } from "$lib/events";
import { getItemInclusions } from "$lib/server/items";
import { requireLogin } from "$lib/server/auth";
import { extractFormData, getItemCreateSchema } from "$lib/server/validations";
import { canUserAddItemToLists } from "$lib/server/services/item-crud.service";
import z from "zod";
import type { List, Prisma } from "$lib/generated/prisma/client";

export const load: PageServerLoad = async ({ params }) => {
    const user = requireLogin();
    const $t = await getFormatter();

    const activeMembership = await getActiveMembership(user);
    const list = await getById(params.id);
    if (!list) {
        error(404, $t("errors.list-not-found"));
    }
    if (!list.public && list.groupId !== activeMembership.groupId) {
        error(404, $t("errors.user-not-in-group"));
    }

    const config = await getConfig(activeMembership.groupId);

    if (
        !config.suggestions.enable &&
        user.id !== list.owner.id &&
        !list.managers.find(({ userId }) => userId === user.id)
    ) {
        error(401, $t("errors.suggestions-are-disabled"));
    }

    const lists = await getAvailableLists(list.owner.id, user.id);

    const isOwnerOrManager =
        list.owner.id === user.id || list.managers.find(({ userId }) => userId === user.id) !== undefined;
    return {
        user,
        lists,
        list: {
            id: list.id,
            owner: {
                name: list.owner.name,
                isMe: isOwnerOrManager
            }
        },
        suggestion: !isOwnerOrManager,
        suggestionMethod: config.suggestions.method
    };
};

export const actions: Actions = {
    default: async ({ request, params, url: requestUrl }) => {
        const user = requireLogin();
        const $t = await getFormatter();

        const activeMembership = await getActiveMembership(user);

        const list = await getById(params.id);
        if (!list) {
            return fail(404, { success: false, message: $t("errors.list-not-found") });
        }
        if (!list.public && list.groupId !== activeMembership.groupId) {
            return fail(404, { success: false, message: $t("errors.user-not-in-group") });
        }

        const itemCreateSchema = await getItemCreateSchema();
        const form = await request.formData().then(extractFormData).then(itemCreateSchema.safeParse);

        if (!form.success) {
            z.treeifyError(form.error);
            return fail(400, { errors: z.flattenError(form.error).fieldErrors });
        }
        const {
            url,
            imageUrl,
            image,
            name,
            price,
            currency,
            quantity,
            note,
            lists: desiredLists,
            mostWanted
        } = form.data;

        if (
            !(await canUserAddItemToLists(
                user.id,
                list.owner.id,
                desiredLists.map(({ id }) => id)
            ))
        ) {
            return fail(400, { errors: { lists: [$t("errors.not-authorized")] } });
        }

        let newImageFile: string | undefined | null;
        if (image && isValidImage(image)) {
            newImageFile = await createImage(name, image);
        } else if (imageUrl) {
            newImageFile = await createImage(name, imageUrl);
        }

        let itemPriceId = null;
        if (price && currency) {
            await client.itemPrice
                .create({
                    data: {
                        value: getMinorUnits(parseFloat(price), currency, getLocale()),
                        currency
                    }
                })
                .then((itemPrice) => (itemPriceId = itemPrice.id));
        }

        const listIds = desiredLists.map(({ id }) => id);
        const lists = await client.list.findMany({
            select: {
                id: true,
                ownerId: true,
                groupId: true,
                managers: {
                    select: {
                        userId: true
                    }
                }
            },
            where: {
                id: {
                    in: listIds
                }
            }
        });

        const nextDisplayOrderByList = await getNextDisplayOrderForLists(listIds, mostWanted);

        const listItems: Prisma.ListItemUncheckedCreateWithoutItemInput[] = await Promise.all(
            lists.map(async (l) => {
                const config = await getConfig(l.groupId);
                return {
                    listId: l.id,
                    addedById: user.id,
                    approved: determineApprovalStatus(config, l, user),
                    displayOrder: nextDisplayOrderByList[l.id] || 0
                };
            })
        );

        const item = await client.item.create({
            data: {
                userId: list.owner.id,
                name,
                url,
                note,
                imageUrl: newImageFile,
                createdById: user.id,
                itemPriceId,
                quantity,
                mostWanted,
                lists: {
                    create: listItems
                }
            },
            include: getItemInclusions()
        });

        itemEmitter.emit(ItemEvent.ITEM_CREATE, item);

        const redirectTo = requestUrl.searchParams.get("redirectTo");
        redirect(302, redirectTo || "/");
    }
};

interface PartialList extends Pick<List, "id" | "groupId" | "ownerId"> {
    managers: { userId: string }[];
}

const determineApprovalStatus = (config: Config, list: PartialList, user: LocalUser) => {
    if (list.ownerId === user.id || config.suggestions.method !== "approval") {
        return true;
    }

    return list.managers.some(({ userId }) => userId === user.id);
};
