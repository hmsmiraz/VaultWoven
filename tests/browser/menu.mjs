export async function openMenu(page) {
  await page.getByRole("navigation", { name: "Main" }).waitFor();
}
