import assert from "node:assert/strict";
import process from "node:process";
import { origin, secret } from "../authentication/fixtures.mjs";
import { withLocalBrowser } from "../support/browser.mjs";
import { dayOffset } from "./fixtures.mjs";

const { fetch } = globalThis;

export function withBrowser(run) {
  return withLocalBrowser(run, {
    origin, workdir: process.env.INTELLILEARN_TEST_WORKDIR, chromePath: process.env.INTELLILEARN_TEST_CHROME,
  });
}

export async function testBrowser(t, { admin, teacher, date }) {
  await t.test("Headless Chrome at mobile width exercises filtering, validation, confirmations and Teacher access", () =>
    withBrowser(async ({ command, evaluate, waitText, waitFor, click, setValue, useSession }) => {
      await useSession(admin);
      await command("Page.navigate", { url: origin + "/account/administrator/institution" });
      await waitText("h1", "Institutional management");
      await click('nav[aria-label="Institutional sections"] a', "Subjects");
      await waitText("#section-heading", "Subjects");
      assert.ok(await evaluate("Math.abs(document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1"));
      await setValue("input[name=q]", "CASE-TEST");
      await click("form[aria-label='Filter records'] button", "Apply filters");
      await waitFor(() => evaluate("location.search.includes('CASE-TEST')"), "search results URL");
      await waitText("main ul", "CASE-TEST");
      assert.ok(await evaluate("!document.querySelector('main ul').textContent.includes('OTHER-A')"));
      await click('nav[aria-label="Institutional sections"] a', "Academic sessions");
      await waitText("#section-heading", "Academic sessions");
      await waitFor(async () => {
        await click("button", "Add academic session");
        return evaluate("!!document.querySelector('dialog[open]')");
      }, "the session form");
      assert.equal(await evaluate("document.querySelector('dialog form').checkValidity()"), false);
      await setValue("dialog input[name=name]", "Fixture browser session");
      await setValue("dialog input[name=startsOn]", dayOffset(date, 50));
      await setValue("dialog input[name=endsOn]", dayOffset(date, 60));
      await setValue("dialog input[name=sourceReference]", "Fixture browser calendar");
      await evaluate("document.querySelector('dialog input[name=verified]').click()");
      await click("dialog button", "Save academic session");
      await waitText("main [role=status]", "Institutional record saved.");
      await waitText("main ul", "Fixture browser session");
      await click('nav[aria-label="Institutional sections"] a', "Teacher assignments");
      await waitText("#section-heading", "Teacher assignments");
      await waitFor(() => evaluate("document.querySelector('main ul').textContent.includes('CASE-TEST')"), "assignment rows");
      await click("button", "Deactivate allocation");
      await waitText("dialog[open]", "Confirm deactivate");
      await click("dialog button", "Cancel");
      await waitFor(() => evaluate("!document.querySelector('dialog[open]')"), "canceled confirmation");
      assert.ok(await evaluate("document.querySelector('main ul').textContent.includes('Active')"));

      await useSession(teacher);
      await command("Page.navigate", { url: origin + "/account/teacher/allocations" });
      await waitText("h1", "My allocations");
      await waitText("main ul", "CASE-TEST");
      assert.equal(await evaluate("document.querySelectorAll('main ul li').length"), 1);
      const html = await evaluate("document.documentElement.innerHTML");
      assert.ok(!html.includes(secret));
      const assets = await evaluate("[...document.scripts].map(script => script.src).filter(url => url.startsWith(location.origin + '/_next/'))");
      for (const asset of assets) assert.ok(!(await (await fetch(asset)).text()).includes(secret));
    }));
}
