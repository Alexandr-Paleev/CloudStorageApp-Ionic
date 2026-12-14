import { test, expect, env, supabaseReady, FIRST_LOAD } from './fixtures';

/**
 * Guards the only permanent route into billing.
 *
 * UpgradeBanner is hidden until storage is 80% full, so before the header link
 * existed a user simply could not reach the plans page — the paid tier was
 * unreachable in normal use, and Pro users had no way to the customer portal.
 *
 * The throwaway account comes from the fixture; billing itself is behind a
 * flag, so the UI under test only exists where that flag is on.
 */
const billingEnabled = env('VITE_BILLING_ENABLED') === 'true';

test.describe('Billing entry point', () => {
  test.skip(
    !supabaseReady || !billingEnabled,
    'needs Supabase credentials and VITE_BILLING_ENABLED=true'
  );

  test('the dashboard header offers a way to the plans page', async ({ page }) => {
    await page.goto('/dashboard');

    const link = page.getByTestId('pricing-link');
    await expect(link).toBeVisible();

    await link.click();

    await expect(page).toHaveURL(/\/pricing$/);
    // The plans wait for the profile, the page's first answer from the database.
    await expect(page.locator('.pricing-heading')).toContainText('Choose your plan', FIRST_LOAD);
  });

  test('a free user is offered the upgrade on the plans page', async ({ page }) => {
    await page.goto('/pricing');

    const upgrade = page.locator('ion-button.premium-button');
    await expect(upgrade).toContainText('Upgrade to Pro', FIRST_LOAD);
  });
});
