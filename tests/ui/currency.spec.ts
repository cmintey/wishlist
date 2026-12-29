import { test } from "../fixtures";
import { UserMenu } from "../modules/user-menu";
import { ListsPage } from "../pageObjects/lists.page";
import { randomString } from "../util";

test("group default currency is preselected for new items", async ({ page }) => {
    await new UserMenu(page)
        .manageGroup()
        .then((page) => page.clickSettingsTab())
        .then((page) => page.setDefaultCurrency("EUR"));

    const listsPage = new ListsPage(page);
    await listsPage.goto();

    const list = await listsPage.getListAt(0);
    const listPage = await list.click();

    const name = randomString();
    const createItemPage = await listPage.createItem();
    await createItemPage
        .getForm()
        .then((f) => f.assertCurrency("EUR"))
        .then((f) => f.fillName(name))
        .then((f) => f.fillPrice(12.5));
    await createItemPage.create();

    await listPage.at();
    await listPage
        .getItemAt(0)
        .then((item) => item.assertName(name))
        .then((item) => item.assertPrice("€12.50"));
});
