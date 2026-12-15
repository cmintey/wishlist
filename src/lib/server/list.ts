import { init } from "@paralleldrive/cuid2";
import { client } from "./prisma";
import { claimFilter } from "./sort-filter-util";
import { toItemOnListDTO } from "../dtos/item-mapper";
import { getItemInclusions } from "./items";
import type { Prisma } from "$lib/generated/prisma/client";
import { getConfig } from "./config";
import { itemSorter } from "$lib/comparators";
import { error } from "@sveltejs/kit";
import { getFormatter } from "./i18n";
import { ItemEvent } from "$lib/events";
import { itemEmitter } from "./events/emitters";
import type { ListOperation } from "./validations";

export interface GetItemsOptions {
    filter: string | null;
    sort: string | null;
    sortDir: string | null;
    suggestionMethod: SuggestionMethod;
    listOwnerId: string;
    listManagers?: Set<string>;
    loggedInUserId: string | null;
    isSelfClaimable?: boolean;
}

export interface ListProperties {
    name?: string | null;
    icon?: string | null;
    iconColor?: string | null;
    public?: boolean;
    hideOwner?: boolean;
}

export const create = async (ownerId: string, groupId: string, otherData?: ListProperties) => {
    const cuid2 = init({ length: 10 });
    return await client.list.create({
        data: {
            id: cuid2(),
            ownerId,
            groupId,
            ...otherData
        }
    });
};

export const adjustListManagers = async (listId: string, managers: string[] | null) => {
    if (!managers) {
        return;
    }
    const existingManagers = await client.listManager.findMany({
        where: {
            listId
        }
    });
    const managersToDelete = existingManagers.filter(({ userId }) => !managers.includes(userId)).map(({ id }) => id);
    const managersToCreate = managers.filter(
        (userId) => existingManagers.find((manager) => manager.userId === userId) === undefined
    );
    await client.$transaction([
        client.listManager.deleteMany({ where: { id: { in: managersToDelete } } }),
        client.listManager.createMany({
            data: managersToCreate.map((userId) => ({ listId, userId }))
        })
    ]);
};

export const deleteList = async (id: string) => {
    return client.$transaction(async (tx) => {
        const list = await tx.list.delete({
            select: {
                id: true,
                items: {
                    select: {
                        item: {
                            select: {
                                id: true,
                                userId: true,
                                lists: {
                                    select: {
                                        id: true
                                    }
                                }
                            }
                        }
                    }
                }
            },
            where: {
                id
            }
        });
        const orphanedItems = list.items
            .map((li) => li.item)
            .filter((i) => i.lists.filter((l) => l.id !== list.id).length === 0)
            .map((i) => i.id);
        await tx.item.deleteMany({
            where: {
                id: {
                    in: orphanedItems
                }
            }
        });
    });
};

export const deleteLists = async (ownerId: string | undefined, groupId: string) => {
    return client.$transaction(async (tx) => {
        const lists = await tx.list.findMany({
            select: {
                id: true,
                items: {
                    select: {
                        item: {
                            select: {
                                id: true,
                                userId: true,
                                lists: {
                                    select: {
                                        id: true
                                    }
                                }
                            }
                        }
                    }
                }
            },
            where: {
                ownerId,
                groupId
            }
        });
        await tx.list.deleteMany({
            where: {
                id: {
                    in: lists.map((l) => l.id)
                }
            }
        });
        const listIds = new Set(lists.map((l) => l.id));
        const orphanedItems = lists
            .flatMap((list) => list.items)
            .map((li) => li.item)
            .filter((i) => i.lists.filter((l) => !listIds.has(l.id)).length === 0)
            .map((i) => i.id);
        await tx.item.deleteMany({
            where: {
                id: {
                    in: orphanedItems
                }
            }
        });
    });
};

export const getById = async (id: string) => {
    return await client.list.findUnique({
        select: {
            id: true,
            name: true,
            owner: {
                select: {
                    id: true,
                    username: true,
                    name: true
                }
            },
            managers: {
                select: {
                    userId: true
                }
            },
            groupId: true,
            public: true,
            description: true,
            allowSelfClaims: true,
            notForMe: true
        },
        where: {
            id
        }
    });
};

export const getItems = async (listId: string, options: GetItemsOptions) => {
    const list = await client.list.findUnique({
        where: {
            id: listId
        },
        select: {
            id: true
        }
    });

    if (!list) {
        return [];
    }

    const items = await client.item.findMany({
        where: {
            lists: {
                some: {
                    listId: list.id
                },
                every: getItemsFilter(options)
            }
        },
        include: getItemInclusions(list.id)
    });

    return items
        .filter((item) => item.lists.length > 0) // need to filter out items not on a list because prisma generates a stupid query
        .map((i) => toItemOnListDTO(i, list.id))
        .filter(claimFilter(options.filter, options.loggedInUserId))
        .toSorted(
            itemSorter({
                sort: options.sort,
                dir: options.sortDir,
                userId: options.loggedInUserId,
                listOwnerId: options.listOwnerId,
                isSelfClaimable: options.isSelfClaimable
            })
        );
};

export const getSlimItems = async (listId: string, options: GetItemsOptions, nameFilter?: string | undefined) => {
    const list = await client.list.findUnique({
        where: {
            id: listId
        },
        select: {
            id: true
        }
    });

    if (!list) {
        return [];
    }

    const items = await client.item.findMany({
        where: {
            name: {
                contains: nameFilter
            },
            lists: {
                some: {
                    listId: list.id
                },
                every: getItemsFilter(options)
            }
        },
        select: {
            id: true,
            name: true,
            lists: {
                select: {
                    displayOrder: true
                },
                where: {
                    listId: list.id
                }
            }
        }
    });

    return items
        .filter((item) => item.lists.length > 0) // need to filter out items not on a list because prisma generates a stupid query
        .toSorted((a, b) => (a.lists[0].displayOrder ?? Infinity) - (b.lists[0].displayOrder ?? Infinity));
};

const getItemsFilter = (options: GetItemsOptions) => {
    const itemListFilter: Prisma.ListItemWhereInput = {};

    // In "approval" mode, don't show items awaiting approval unless the logged in user is the owner or manager
    if (
        options.suggestionMethod === "approval" &&
        !options.loggedInUserId &&
        options.loggedInUserId !== options.listOwnerId &&
        !options.listManagers?.has(options.loggedInUserId || "")
    ) {
        itemListFilter.approved = true;
    }

    // In "surprise" mode, only show the items the owner or other managers added
    if (
        options.suggestionMethod === "surprise" &&
        (options.loggedInUserId === options.listOwnerId ||
            (options.loggedInUserId && options.listManagers?.has(options.loggedInUserId)))
    ) {
        if (options.listManagers) {
            itemListFilter.addedById = {
                in: [options.listOwnerId, ...options.listManagers]
            };
        } else {
            itemListFilter.addedById = options.loggedInUserId;
        }
    }

    return itemListFilter;
};

const availableListSelection: Prisma.ListFindManyArgs["select"] = {
    id: true,
    name: true,
    public: true,
    owner: {
        select: {
            name: true
        }
    },
    group: {
        select: {
            id: true,
            name: true
        }
    },
    managers: {
        select: {
            userId: true
        }
    }
};

/**
 * Returns all lists that are owned by ownerId that can be accessed by loggedInUserId.
 * Accessed in this context means the logged in user is either in the same group as the list,
 * the list is public, or is a manager of the list. In the first two scenarios,
 * suggestions must be enabled for the group.
 */
export const getAvailableLists = async (ownerId: string, loggedInUserId: string) => {
    if (ownerId === loggedInUserId) {
        const usersLists = await client.list.findMany({
            select: availableListSelection,
            where: {
                ownerId
            }
        });
        const managedLists = await client.list.findMany({
            select: availableListSelection,
            where: {
                managers: {
                    some: {
                        userId: ownerId
                    }
                }
            }
        });
        return {
            usersLists: usersLists.map((l) => ({
                ...l,
                permissions: {
                    canAdd: true,
                    canDelete: true,
                    canReorder: true
                }
            })),
            managedLists: managedLists.map((l) => ({
                ...l,
                permissions: {
                    canAdd: true,
                    canDelete: true,
                    canReorder: true
                }
            }))
        };
    }

    const managedLists = await client.list.findMany({
        select: availableListSelection,
        where: {
            ownerId,
            managers: {
                some: {
                    userId: loggedInUserId
                }
            }
        }
    });

    const overlappingGroups = await Promise.all([
        client.userGroupMembership.findMany({
            select: {
                groupId: true
            },
            where: {
                userId: ownerId
            }
        }),
        client.userGroupMembership.findMany({
            select: {
                groupId: true
            },
            where: {
                userId: loggedInUserId
            }
        })
    ]).then(([ownersGroups, loggedInUsersGroups]) => {
        const ownersGroupIds = new Set(ownersGroups.map(({ groupId }) => groupId));
        const loggedInUserGroupIds = new Set(loggedInUsersGroups.map(({ groupId }) => groupId));
        return ownersGroupIds.intersection(loggedInUserGroupIds);
    });

    const ownersListsInCommonGroups = await client.list.findMany({
        select: availableListSelection,
        where: {
            ownerId,
            groupId: {
                in: [...overlappingGroups]
            }
        }
    });

    const ownersPublicLists = await client.list.findMany({
        select: availableListSelection,
        where: {
            ownerId,
            public: true,
            id: {
                notIn: ownersListsInCommonGroups.map(({ id }) => id)
            }
        }
    });

    const distinctLists: Set<string> = new Set(managedLists.map(({ id }) => id));
    const listsAvailable = [...managedLists];
    for (const list of [...ownersListsInCommonGroups, ...ownersPublicLists]) {
        const groupConfig = await getConfig(list.group.id);
        if (groupConfig.suggestions.enable && !distinctLists.has(list.id)) {
            listsAvailable.push(list);
            distinctLists.add(list.id);
        }
    }

    return {
        usersLists: listsAvailable.map((l) => ({
            ...l,
            permissions: {
                canAdd: true,
                canDelete: l.managers.some(({ userId }) => userId === loggedInUserId),
                canReorder: l.managers.some(({ userId }) => userId === loggedInUserId)
            }
        })),
        managedLists: []
    };
};

export const getNextDisplayOrderForLists = async (listIds: string[], mostWanted = false) => {
    if (mostWanted) {
        return listIds.reduce(
            (accum, listId) => {
                accum[listId] = -1;
                return accum;
            },
            {} as Record<string, number>
        );
    } else {
        const maxDisplay = await client.listItem.groupBy({
            by: ["listId"],
            _max: {
                displayOrder: true
            },
            _count: {
                id: true
            },
            where: {
                listId: {
                    in: listIds
                }
            }
        });
        return maxDisplay.reduce(
            (accum, curr) => {
                accum[curr.listId] = curr._max.displayOrder ? curr._max.displayOrder + 1 : curr._count.id;
                return accum;
            },
            {} as Record<string, number>
        );
    }
};

export const getItemDisplayOrder = async (listId: string, itemId: number, fallbackOrder: number = 0) => {
    const beforeItem = await client.listItem.findUnique({
        select: {
            displayOrder: true
        },
        where: {
            listId_itemId: {
                listId,
                itemId
            }
        }
    });
    return beforeItem ? beforeItem.displayOrder : fallbackOrder;
};

export const incrementDisplayOrder = async (listId: string, displayOrder: number) => {
    await client.listItem.updateMany({
        data: {
            displayOrder: {
                increment: 1
            }
        },
        where: {
            listId: listId,
            displayOrder: {
                gte: displayOrder
            }
        }
    });
    itemEmitter.emit(ItemEvent.ITEMS_UPDATE, { listId });
};

type ListForManageCheck = {
    owner: {
        id: string;
    };
    managers: {
        userId: string;
    }[];
};
export const canUserManageList = (userId: string, list: ListForManageCheck) => {
    const managerIds = new Set(list.managers.map(({ userId }) => userId));
    if (list.owner.id !== userId && !managerIds.has(userId)) {
        return false;
    }
    return true;
};
