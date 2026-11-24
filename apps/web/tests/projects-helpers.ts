/**
 * Projects' "Manage productions" fold (the designer's pages as preview36, 24
 * November 2026): preview36's screen is its cards, and the page's own
 * management folds under them. The fold remembers being open in the tab
 * (components/ProjectsManageFold.tsx), because creating or switching a
 * production reloads the page — so this opens it only when it is shut.
 *
 * The state is read after `pageReady`: the fold is server-rendered shut and a
 * remembered one opens itself on hydration, which `pageReady` waits for.
 */
import { expect, type Page } from '@playwright/test';

import { pageReady } from './fixtures';

export async function openProjectsManage(page: Page): Promise<void> {
  await pageReady(page);
  const fold = page.getByTestId('projects-manage');
  await expect(fold).toBeAttached();
  if ((await fold.getAttribute('open')) === null) await page.getByTestId('projects-manage-open').click();
  await expect(fold).toHaveAttribute('open', '');
}
