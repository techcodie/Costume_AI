/**
 * ══ J.6 A STUDENT'S ASSIGNMENT — walked by clicking (Update 5, Prompt 15f; Appendix J) ══
 *
 * A fresh organisation, two people in two browsers: the teacher who sets the
 * assignment (the studio's owner) and a student in the same studio, each
 * signed in as their role. Each person's first page is the only address
 * typed; after it the walk moves ONLY by clicking — the Students workspace's
 * own menu, cards, buttons — so a missing link fails here, at the step that
 * needed it.
 *
 *   0. The teacher sets and publishes the assignment (where the journey starts).
 *   1. The student opens the assignment.
 *   2. They make a moodboard from it ("Make a moodboard for this": a study
 *      board named for it, its instructions as the brief), present it (the
 *      printable sheet), and submit the assignment with that sheet as a PDF.
 *   3. The teacher grades it with feedback, and the feedback appears on the
 *      student's assignment.
 *
 * ── WHERE THIS STOPS SHORT OF APPENDIX J, AND WHY ──
 *
 * "…with a link back to the moodboard" is not asserted, because nothing
 * records which board a submission is: a submission holds a production or a
 * file (`PUT /v1/assignments/:id/submission`), and a study board names no
 * assignment (packages/db 0085). Relating the two needs a column and the
 * submission route taking it — a migration and an API change, which a
 * journey does not make. For the same reason the board itself cannot be
 * submitted: the student hands in its presented sheet, a copy, not a link.
 *
 * Records are addressed by identity (`data-assignment`, `data-board-id`,
 * `data-submission`), never by their titles.
 */
import { expect, test } from '@playwright/test';

import { seedOrg, useSession } from '../fixtures';
import { browserFor, memberOf } from './people';

test('J.6 a student’s assignment: opened, a moodboard made from it and presented, submitted, and graded with feedback, by clicking', async ({ page, context, browser }) => {
  test.setTimeout(240_000);
  const org = await seedOrg('j6-student-assignment');
  const studentUser = await memberOf(org, { name: 'Rhea Sen', persona: 'student', role: 'designer' });
  const title = 'Silhouettes of the 1920s';
  const instructions = 'Collect ten references for a 1920s evening silhouette and say what each one shows.';

  // 0 · The teacher sets the assignment and publishes it.
  await useSession(context, org);
  await page.goto('/students/assignments');
  await expect(page.getByTestId('assignments-empty')).toBeVisible();
  await page.getByTestId('assignments-new').click();
  await page.getByTestId('assignments-title').pressSequentially(title);
  await expect(page.getByTestId('assignments-title')).toHaveValue(title);
  await page.getByTestId('assignments-instructions').pressSequentially(instructions);
  await page.getByTestId('assignments-publish').click();
  const card = page.getByTestId('assignment');
  await expect(card).toHaveCount(1);
  const assignmentId = await card.getAttribute('data-assignment') ?? '';
  expect(assignmentId).toMatch(/^[0-9a-f-]{36}$/);

  const student = await browserFor(browser, studentUser);
  try {
    const s = student.page;
    // 1 · The student opens the assignment.
    await s.goto('/students/assignments');
    await s.locator(`[data-testid="assignment"][data-assignment="${assignmentId}"]`).click();
    await expect(s).toHaveURL(new RegExp(`/students/assignments/${assignmentId}$`));
    await expect(s.getByTestId('assignment-mine-status')).toHaveText('Not started');

    // 2 · A moodboard made from it: a study board named for the assignment, its instructions as the brief.
    await expect(s.getByTestId('assignment-make-board')).toBeVisible();
    await s.getByTestId('assignment-make-board').click();
    await expect(s).toHaveURL(/\/students\/moodboards\?board=[0-9a-f-]{36}/);
    const boardId = new URL(s.url()).searchParams.get('board') ?? '';
    const board = s.getByTestId('student-board');
    await expect(board).toHaveAttribute('data-board-id', boardId);
    await expect(s.getByTestId('student-board-name')).toHaveValue(title);
    // …presented: the printable sheet of that board.
    await s.getByTestId('student-board-present').click();
    await expect(s).toHaveURL(new RegExp(`/students/moodboards/${boardId}/present$`));
    await expect(s.getByTestId('study-sheet')).toHaveAttribute('data-board-id', boardId);
    await expect(s.getByTestId('study-sheet-title')).toHaveText(title);
    await expect(s.getByTestId('study-sheet-brief')).toHaveText(instructions);
    /* The presented sheet is a printable page, and a submission is a file or a
       production (the API refuses a bare Submit). So the student hands in the
       sheet as a PDF: `page.pdf()` stands in for the browser's own Print → Save
       as PDF, rendering this page's print styles as that would. */
    const sheet = await s.pdf({ format: 'A4', printBackground: true });
    expect(sheet.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    // …and the assignment submitted with it, back through the workspace's own menu.
    await s.getByTestId('study-sheet-back').click();
    await expect(board).toHaveAttribute('data-board-id', boardId);
    await s.getByTestId('student-nav-student-assignments').click();
    await s.locator(`[data-testid="assignment"][data-assignment="${assignmentId}"]`).click();
    await expect(s).toHaveURL(new RegExp(`/students/assignments/${assignmentId}$`));
    await s.getByTestId('assignment-file').setInputFiles({ name: 'study-board.pdf', mimeType: 'application/pdf', buffer: sheet });
    await expect(s.getByTestId('assignment-mine-status')).toHaveText('In progress');
    await expect(s.getByTestId('assignment-mine').getByRole('link', { name: 'study-board.pdf' })).toBeVisible();
    await s.getByTestId('assignment-submit').click();
    await expect(s.getByTestId('assignment-mine-status')).toHaveText(/^Submitted \d{4}-\d{2}-\d{2}$/);

    // 3 · The teacher opens the assignment from the list and grades the submission, with feedback.
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/students/assignments/${assignmentId}$`));
    const submission = page.getByTestId('submission');
    await expect(submission).toHaveCount(1);
    await expect(submission).toHaveAttribute('data-status', 'submitted');
    const submissionId = await submission.getAttribute('data-submission') ?? '';
    expect(submissionId).toMatch(/^[0-9a-f-]{36}$/);
    const feedback = 'A clear board: the dropped waist reads in every reference. Add the shoes.';
    await page.getByTestId(`grade-${submissionId}`).pressSequentially('A-');
    await expect(page.getByTestId(`grade-${submissionId}`)).toHaveValue('A-');
    await page.getByTestId(`feedback-${submissionId}`).pressSequentially(feedback);
    await expect(page.getByTestId(`feedback-${submissionId}`)).toHaveValue(feedback);
    await page.getByTestId(`grade-save-${submissionId}`).click();
    await expect(submission).toHaveAttribute('data-status', 'graded');

    // The feedback appears on the student's assignment, reached through the workspace's menu.
    await s.getByTestId('student-nav-student-assignments').click();
    await s.locator(`[data-testid="assignment"][data-assignment="${assignmentId}"]`).click();
    await expect(s).toHaveURL(new RegExp(`/students/assignments/${assignmentId}$`));
    await expect(s.getByTestId('assignment-mine-status')).toHaveText('Graded: A-');
    await expect(s.getByTestId('assignment-feedback')).toContainText(feedback);
  } finally {
    await student.close();
  }
});
