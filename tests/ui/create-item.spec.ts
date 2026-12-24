import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures";
import { ListsPage } from "../pageObjects/lists.page";
import { ItemCard } from "../modules/item-card";
import { Toast } from "../modules/toast";
import { randomString } from "../util";

async function openCreateItem(page: Page) {
    const lists = new ListsPage(page);
    await lists.goto();
    const list = await lists.getListAt(0).then((card) => card.click());
    return { list, create: await list.createItem() };
}

/** Answer product lookups with the last part of the URL as the name */
async function mockProducts(page: Page) {
    const requested: string[] = [];
    await page.route("**/api/product?*", async (route) => {
        const url = new URL(route.request().url()).searchParams.get("url")!;
        requested.push(url);
        await route.fulfill({ json: { url, name: url.split("/").at(-1) } });
    });
    return requested;
}

test("create and add another starts with an empty form", async ({ page }) => {
    const { list, create } = await openCreateItem(page);
    const form = await create.getForm();
    const [firstName, secondName] = [randomString(), randomString()];

    await form.fillName(firstName);
    await form.fillPrice("12.50");
    await form.checkNoLimit();
    await form.uploadImage("first-item.png");
    await form.checkMostWanted();
    await form.fillNote("a note");
    await create.createAndStay();
    await new Toast(page).waitForToastWithText("Item created");
    await form.assertEmpty();

    await form.fillName(secondName);
    await form.fillQuantity(3);
    await create.create();

    await list.goto();
    const cards = page.getByTestId("items-container").locator("div.card");
    await expect(cards).toHaveCount(2);
    await new ItemCard(cards.filter({ hasText: firstName })).assertHasImage();
    const second = new ItemCard(cards.filter({ hasText: secondName }));
    await second.assertDefaultImage();
    await second.assertDesiredQuantity(3);
    await second.assertNoNotes();
});

test("create and add another looks up the next product URL", async ({ page }) => {
    const requested = await mockProducts(page);
    const { create } = await openCreateItem(page);
    const form = await create.getForm();

    await page.getByLabel("Item URL").fill("https://example.com/first");
    await page.getByLabel("Item Name").focus();
    await expect(page.getByLabel("Item Name")).toHaveValue("first");
    await create.createAndStay();
    await form.assertEmpty();

    await page.getByLabel("Item URL").fill("https://example.com/second");
    await page.getByLabel("Item Name").focus();
    await expect(page.getByLabel("Item Name")).toHaveValue("second");
    expect(requested).toEqual(["https://example.com/first", "https://example.com/second"]);
});

test("a shared product URL is only used for the first item", async ({ page }) => {
    const requested = await mockProducts(page);
    const { create } = await openCreateItem(page);
    await page.waitForURL((url) => url.pathname.endsWith("/create-item"));
    await page.goto(`${page.url().split("?")[0]}?productUrl=${encodeURIComponent("https://example.com/shared")}`);
    await expect(page.getByLabel("Item Name")).toHaveValue("shared");
    await create.createAndStay();
    await create.getForm().then((form) => form.assertEmpty());
    expect(requested).toEqual(["https://example.com/shared"]);
});
