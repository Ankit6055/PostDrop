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
