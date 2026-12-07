'use strict';

// Production IDs in an imported SVG can match toolbar IDs such as "source".
// Follow the UI users see: a pinned button, or the button inside Advanced tools.
const launcher = (page, id) => page.locator('header nav button#' + id + ', #b14-advanced button#' + id);
async function revealLauncher(page, id) {
  const button = launcher(page, id);
  if (!await button.isVisible()) {
    await page.locator('#b14-advanced-toggle').click();
    await button.waitFor({state: 'visible'});
  }
  return button;
}
async function clickLauncher(page, id) {
  await (await revealLauncher(page, id)).click();
}
async function openDetails(page, selector) {
  const details = page.locator(selector);
  if (await details.count() && await details.getAttribute('open') === null)
    await details.locator(':scope > summary').click();
}
module.exports = {launcher, revealLauncher, clickLauncher, openDetails};
