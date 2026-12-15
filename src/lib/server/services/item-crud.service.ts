import type z from "zod";
import type { itemUpdateSchema } from "../validations";
import { getFormatter, getLocale } from "../i18n";
import { createImage, isValidImage } from "../image-util";
import type { Item, List, ListItem, Prisma, User } from "$lib/generated/prisma/client";
import { client } from "../prisma";
import { error, fail } from "@sveltejs/kit";
import { getMinorUnits } from "$lib/price-formatter";
import { canUserManageList, getAvailableLists, getNextDisplayOrderForLists } from "../list";
import { getConfig } from "../config";
import { userCanEdit } from "$lib/item-util";

// TODO: remove this file

type CreateOrUpdateData = z.infer<typeof itemUpdateSchema>;
interface ListItemOperation {
    listId: string;
    addTo: "none" | "top" | "bottom" | "before";
}
export async function canUserPerformOperation(
    userId: string,
    itemRecipientId: string,
    itemCreatorId: string,
    lists: ListItemOperation[],
    itemId?: number
) {
    let existingLists = [];
    if (itemId) {
        existingLists = await client.listItem.findMany({
            select: {
                list: {
                    select: {
                        id: true,
                        owner: {
                            select: {
                                id: true
                            }
                        },
                        managers: {
                            select: {
                                userId: true
                            }
                        }
                    }
                }
            },
            where: {
                itemId
            }
        });
    }

    /**
     * Scenarios:
     * 1. Logged in user is the item recipient
     * 2. Logged in user is a manager
     */
    for (const list of lists) {
    }
}

async function determineListPermission(listId: string, userId: string) {
    const list = await client.list.findUnique({
        select: {
            id: true,
            groupId: true,
            ownerId: true,
            managers: {
                select: {
                    userId: true
                }
            }
        },
        where: {
            id: listId
        }
    });
    if (!list) {
        return null;
    }

    const groupConfig = await getConfig(list.groupId);

    const isOwnerOrManager =
        list.ownerId === userId || list.managers.some(({ userId: managerId }) => managerId === userId);
    const isListSuggestable = groupConfig.suggestions.enable;
    return {
        canManageList: isOwnerOrManager,
        canAddItems: isOwnerOrManager || isListSuggestable,
        canRemoveItems: isOwnerOrManager,
        canReorderItems: isOwnerOrManager
    };
}

export async function canUserAddItemToLists(userId: string, ownerId: string, listIds: string[]) {
    const requestedListIds = [...new Set(listIds)];
    if (requestedListIds.length === 0) {
        return true;
    }

    const lists = await client.list.findMany({
        select: {
            id: true,
            ownerId: true,
            owner: {
                select: {
                    id: true
                }
            },
            groupId: true,
            public: true,
            managers: {
                select: {
                    userId: true
                }
            }
        },
        where: {
            id: {
                in: requestedListIds
            }
        }
    });

    if (lists.length !== requestedListIds.length) {
        return false;
    }

    for (const list of lists) {
        const userCanManageList = canUserManageList(userId, list);
    }

    const manageableListIds = new Set(
        lists
            .filter(
                (list) =>
                    (ownerId === userId && list.managers.some(({ userId: managerId }) => managerId === userId)) ||
                    (list.ownerId === ownerId &&
                        (list.ownerId === userId ||
                            list.managers.some(({ userId: managerId }) => managerId === userId)))
            )
            .map(({ id }) => id)
    );
    if (ownerId === userId) {
        return lists.every((list) => list.ownerId === ownerId || manageableListIds.has(list.id));
    }

    const otherLists = lists.filter(
        (list) => !manageableListIds.has(list.id) && list.ownerId === ownerId && (list.public || list.groupId !== null)
    );
    const groupIds = [...new Set(otherLists.map(({ groupId }) => groupId).filter((id): id is string => id !== null))];
    const memberships = groupIds.length
        ? await client.userGroupMembership.findMany({
              select: {
                  userId: true,
                  groupId: true
              },
              where: {
                  userId: {
                      in: [...new Set([userId, ownerId])]
                  },
                  groupId: {
                      in: groupIds
                  }
              }
          })
        : [];
    const userGroupIds = new Set(
        memberships.filter(({ userId: memberId }) => memberId === userId).map(({ groupId }) => groupId)
    );
    const ownerGroupIds = new Set(
        memberships.filter(({ userId: memberId }) => memberId === ownerId).map(({ groupId }) => groupId)
    );
    const sharedGroupIds = userGroupIds.intersection(ownerGroupIds);

    const suggestionStatuses = await Promise.all(
        groupIds.map(async (groupId) => [groupId, (await getConfig(groupId)).suggestions.enable] as const)
    );
    const groupsWithSuggestions = new Set(
        suggestionStatuses.filter(([, suggestionsEnabled]) => suggestionsEnabled).map(([groupId]) => groupId)
    );

    return lists.every((list) => {
        if (manageableListIds.has(list.id)) {
            return true;
        }
        return (
            list.ownerId === ownerId &&
            (list.public || sharedGroupIds.has(list.groupId)) &&
            groupsWithSuggestions.has(list.groupId)
        );
    });
}

export async function createOrUpdateItem(user: LocalUser, data: CreateOrUpdateData, itemId?: number) {
    const $t = await getFormatter();

    let item;
    if (itemId) {
        item = await findItemOrThrow(itemId);
    }

    const imageFile = await fetchImage(data, item);
    const itemPriceId = await createItemPrice(data);
}

async function findItemOrThrow(itemId: number) {
    const item = await client.item.findUniqueOrThrow({
        include: {
            user: {
                select: {
                    id: true,
                    name: true
                }
            },
            lists: {
                select: {
                    id: true,
                    addedById: true,
                    displayOrder: true,
                    list: {
                        select: {
                            id: true,
                            ownerId: true,
                            managers: {
                                select: {
                                    userId: true
                                }
                            }
                        }
                    }
                }
            }
        },
        where: {
            id: itemId
        }
    });
    if (!item) {
        const $t = await getFormatter();
        error(404, $t("errors.item-not-found"));
    }
    return item;
}

async function fetchImage(data: CreateOrUpdateData, item?: Pick<Item, "imageUrl">) {
    if (data.image && isValidImage(data.image)) {
        return await createImage(data.name, data.image);
    } else if (data.imageUrl && item?.imageUrl !== data.imageUrl) {
        return await createImage(data.name, data.imageUrl);
    }
    return null;
}

async function createItemPrice(data: CreateOrUpdateData) {
    if (!(data.price && data.currency)) {
        return undefined;
    }
    const itemPrice = await client.itemPrice.create({
        data: {
            value: getMinorUnits(parseFloat(data.price), data.currency, getLocale()),
            currency: data.currency
        }
    });
    return itemPrice.id;
}

interface PartialListWithManagers extends Pick<List, "id" | "groupId" | "ownerId"> {
    managers: { userId: string }[];
}
interface PartialListItem extends Pick<ListItem, "id" | "addedById" | "displayOrder"> {
    list: PartialListWithManagers;
}
interface ItemWithList extends Pick<Item, "id" | "createdById" | "mostWanted"> {
    user: Pick<User, "id" | "name">;
    lists: PartialListItem[];
}

async function validateLists(user: LocalUser, ownerId: string, data: CreateOrUpdateData, item?: ItemWithList) {
    if (data.lists === undefined) {
        return;
    }
    const $t = await getFormatter();
    if (data.lists.length === 0) {
        return fail(400, { errors: { lists: [$t("errors.an-item-must-be-added-to-at-least-one-list")] } });
    }

    const availableListIds = await getAvailableLists(item?.user.id ?? ownerId, user.id).then(
        ({ usersLists, managedLists }) => new Set([...usersLists, ...managedLists].map(({ id }) => id))
    );
    const existingListIds = new Set(item?.lists.map((listItem) => listItem.list.id));

    const desiredLists = await client.list.findMany({
        select: {
            id: true,
            name: true,
            ownerId: true,
            owner: {
                select: {
                    id: true,
                    name: true
                }
            },
            groupId: true,
            managers: {
                select: {
                    userId: true
                }
            }
        },
        where: {
            id: {
                in: data.lists.map(({ id }) => id)
            }
        }
    });

    for (const desiredList of desiredLists) {
        if (existingListIds.has(desiredList.id)) {
            // If updating list order
            // Check if list owner or manager
        } else {
            // New item on list
            // Check is user has permissions to add
        }
    }

    const createErrors = desiredLists
        .filter((list) => availableListIds.has(list.id))
        .map(
            (list) =>
                "User does not have permission to add to " +
                (list.name || $t("wishes.wishes-for", { values: { name: list.owner.name } }))
        );

    const deleteErrors = item?.lists
        .filter((existingListItem) => !desiredLists.find((desiredList) => desiredList.id === existingListItem.list.id))
        .filter((listItem) => listItem.addedById)
        .map((list) => "User does not have permission");

    if (createErrors) {
        return fail(400, { errors: { lists: [...createErrors] } });
    }
}

function userCanAddToList(
    desiredList: PartialListWithManagers,
    availableListIds: Set<string>,
    existingListItems: PartialListItem[]
) {}

function userCanRemoveFromList(
    desiredList: PartialListWithManagers,
    availableListIds: Set<string>,
    existingListItems: PartialListItem[]
) {}

function userCanModifyListOrder(
    desiredList: PartialListWithManagers,
    availableListIds: Set<string>,
    existingListItems: PartialListItem[]
) {}

async function getLinkedLists(user: LocalUser, data: CreateOrUpdateData, item?: ItemWithList) {
    if (data.lists === undefined) {
        return undefined;
    }

    if (data.lists.length === 0) {
        const $t = await getFormatter();
        return fail(400, { errors: { lists: [$t("errors.an-item-must-be-added-to-at-least-one-list")] } });
    }

    const desiredLists = await client.list.findMany({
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
                in: data.lists.map(({ id }) => id)
            }
        }
    });
    // TODO: check list permissions for user

    const desiredListIds = new Set(desiredLists.map(({ id }) => id));

    const nextDisplayOrderByList = await getNextDisplayOrderForLists([...desiredListIds], data.mostWanted);

    const listItemsToDelete = item?.lists
        // only the list owner or the person who added the item can remove it from the list
        .filter(
            (listItem) =>
                !desiredListIds.has(listItem.list.id) &&
                (listItem.addedById === user.id || listItem.list.ownerId === user.id)
        )
        .map(({ id }) => id);

    const listItemsToCreate = await Promise.all(
        desiredLists
            // only create list items which are not already existing
            .filter((l) => item?.lists.find(({ list }) => list.id === l.id) === undefined)
            .map(async (l) => {
                const config = await getConfig(l.groupId);
                return {
                    listId: l.id,
                    addedById: user.id,
                    approved: determineApprovalStatus(config, l, user),
                    displayOrder: nextDisplayOrderByList[l.id] || 0
                };
            })
    );

    let listItemsToUpdate: Prisma.ListItemUpdateWithWhereUniqueWithoutItemInput[] | undefined = undefined;
    // If item is newly most wanted, then update existing lists
    if (item && !item.mostWanted && data.mostWanted) {
        listItemsToUpdate = desiredLists
            // existing lists only
            .filter((l) => item.lists.find(({ list }) => list.id === l.id) !== undefined)
            .map((list) => ({
                data: {
                    displayOrder: -1
                },
                where: {
                    listId_itemId: {
                        itemId: item.id,
                        listId: list.id
                    }
                }
            }));
    }
    return {
        create: listItemsToCreate,
        update: listItemsToUpdate,
        deleteMany: {
            id: {
                in: listItemsToDelete
            }
        }
    } satisfies Prisma.ListItemUpdateManyWithoutItemNestedInput;
}

const determineApprovalStatus = (config: Config, list: PartialListWithManagers, user: LocalUser) => {
    if (list.ownerId === user.id || config.suggestions.method !== "approval") {
        return true;
    }

    return list.managers.some(({ userId }) => userId === user.id);
};
