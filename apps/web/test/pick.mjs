// A dropdown's button. Its list has the same name, and stays in the page.
export const dropdown = (page, name) =>
  page.getByLabel(name, { exact: true }).and(page.locator('button'))
// Chooses from a dropdown the way people do: open it, then press an option.
export async function pick(control, name) {
  const page = control.page()
  await control.click()
  await page.getByRole('option', { name, exact: true }).click()
  await page.getByRole('listbox').waitFor({ state: 'hidden' })
}
// Opens the list of accounts a post goes to on a platform, and closes it after,
// unless what was done there already has.
export async function posting(page, platform, act) {
  const list = page.locator('.picks:visible')
  await page.getByRole('button', { name: `, ${platform} accounts` }).click()
  await list.waitFor()
  const result = await act(list)
  if (await list.isVisible()) await page.keyboard.press('Escape')
  await list.waitFor({ state: 'hidden' })
  return result
}
