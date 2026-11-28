// Shared navigation helper for the explicit new/resubmission starting step.
export async function beginNewSubmission(page) {
  const submit = page.getByRole('button', { name: 'Submit for approval', exact: true })
  const start = page.getByRole('heading', { name: 'Start a submission', exact: true })
  await submit.or(start).first().waitFor()
  if (await start.isVisible()) {
    await page.getByRole('radio', { name: 'New submission', exact: true }).locator('..').click()
    await page.getByRole('button', { name: 'Continue with new submission', exact: true }).click()
  }
  await submit.waitFor()
}
