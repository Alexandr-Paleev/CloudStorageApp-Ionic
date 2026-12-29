import { test, expect, seedFile, seedFolder, supabaseReady, FIRST_LOAD } from './fixtures';

/**
 * Moving through folders, and managing them from the interface.
 *
 * Three things that the schema always supported and the interface never did:
 * a path deeper than one level, a way back to the folder above rather than to
 * the root, and renaming or deleting a folder without opening the database.
 * And one that the database refused until migration 037: moving a file.
 */
test.describe('Folders, from the inside', () => {
  test.skip(!supabaseReady, 'needs Supabase credentials in .env');

  /* The two waits on the network below, fifteen seconds for the first load
     and twenty for the deletion, would between them spend Playwright's
     default thirty for the whole test, its accounts and seeding included. */
  test.describe.configure({ timeout: 60_000 });

  test('walks a nested path, moves a file, renames a folder and deletes one', async ({
    page,
    user,
  }) => {
    const work = await seedFolder(user.id, 'Work');
    const invoices = await seedFolder(user.id, 'Invoices', work);
    await seedFile(user.id, { name: 'deep-invoice.pdf', folderId: invoices });
    await seedFile(user.id, { name: 'loose-invoice.pdf' });

    await page.goto(`/dashboard/${invoices}`);

    await test.step('the breadcrumb bar shows the whole path', async () => {
      // The page's first answers from the database: the path and the files.
      const crumbs = page.locator('.folder-breadcrumbs');
      await expect(crumbs).toContainText('Home', FIRST_LOAD);
      await expect(crumbs).toContainText('Work');
      await expect(crumbs).toContainText('Invoices');
      const file = page.locator('.file-list-item', { hasText: 'deep-invoice.pdf' });
      await expect(file).toBeVisible(FIRST_LOAD);
    });

    await test.step('back goes one level up, not to the root', async () => {
      // The old arrow went to /dashboard from any depth, which from here is
      // two levels rather than one.
      await page.locator('ion-button[title="Up one folder"]').click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/${work}$`));
      await expect(page.locator('.folder-card', { hasText: 'Invoices' })).toBeVisible();
    });

    await test.step('a crumb goes straight to the root', async () => {
      await page.locator('.folder-breadcrumbs button', { hasText: 'Home' }).click();
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.locator('.folder-card', { hasText: 'Work' })).toBeVisible();
    });

    await test.step('moving a file into a folder two levels down', async () => {
      const loose = page.locator('.file-list-item', { hasText: 'loose-invoice.pdf' });
      await loose.click();
      await page.locator('.action-button', { hasText: 'Move' }).click();

      const dialog = page.getByLabel('Move to');
      await dialog.getByText('Work/Invoices').click();
      // The grant is on one column, and only the real database checks it.
      const moved = page.waitForResponse(
        (r) => r.url().includes('/rest/v1/files') && r.request().method() === 'PATCH'
      );
      await dialog.locator('button', { hasText: 'Move' }).click();
      expect((await moved).status(), 'the database should let a file be moved').toBe(200);

      await page.goBack();
      await expect(page.locator('.folder-card', { hasText: 'Work' })).toBeVisible();
      await expect(loose).toHaveCount(0);
    });

    await test.step('renaming a folder', async () => {
      await page.getByTestId(`folder-actions-${work}`).click();
      await page.locator('ion-action-sheet button', { hasText: 'Rename' }).click();

      /* Scoped to this dialog by its header: the dashboard now renders three
         alerts, and every one of them with an input puts that input in the
         DOM whether it is showing or not. */
      const input = page.getByLabel('Rename folder').getByPlaceholder('Folder name');
      await input.waitFor({ state: 'visible' });
      await input.click();
      await input.press('ControlOrMeta+a');
      await input.pressSequentially('Archive');
      await page.getByLabel('Rename folder').locator('button', { hasText: 'Save' }).click();

      await expect(page.locator('.folder-card', { hasText: 'Archive' })).toBeVisible();
      await expect(page.locator('.folder-card', { hasText: 'Work' })).toHaveCount(0);
    });

    await test.step('the renamed folder opens under its new name', async () => {
      /* Its page was opened above, under the old name, and the rename was
         made from the page above it. The title was read from what that first
         visit had cached, and for five minutes the folder opened as "Work"
         below breadcrumbs that already said "Archive". */
      await page.locator('.folder-card', { hasText: 'Archive' }).click();
      await expect(page).toHaveURL(new RegExp(`/dashboard/${work}$`));
      await expect(page.locator('.folder-breadcrumbs')).toContainText('Archive');
      await expect(page.locator('ion-title')).toHaveText('Archive');

      await page.locator('ion-button[title="Up one folder"]').click();
      await expect(page).toHaveURL(/\/dashboard$/);
    });

    await test.step('deleting it takes what is inside with it', async () => {
      await page.getByTestId(`folder-actions-${work}`).click();
      await page.locator('ion-action-sheet button', { hasText: 'Delete' }).click();

      // The dialog says what goes, because it is more than what was clicked.
      const dialog = page.getByLabel('Delete folder?');
      await expect(dialog).toContainText('everything inside it');

      await dialog.locator('button', { hasText: 'Delete' }).click();

      /* Deleting a folder is not one request: every file goes out through its
         provider and then its row, one at a time, and the folders follow from
         the deepest up. Six round trips to Supabase here, so the default five
         seconds is a measure of the network rather than of the feature. */
      const removed = { timeout: 20_000 };
      await expect(page.locator('.folder-card', { hasText: 'Archive' })).toHaveCount(0, removed);

      // Both files two levels down went with it, the moved one too — search
      // reaches every folder, so this would find either if it had survived.
      await page.getByTestId('file-search').locator('input').fill('invoice');
      await expect(page.locator('.file-list-item')).toHaveCount(0, removed);
    });
  });
});
