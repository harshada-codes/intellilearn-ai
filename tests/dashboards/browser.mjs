import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { URL } from "node:url";
import { origin, secret } from "../authentication/fixtures.mjs";
import { withBrowser } from "../institutional/browser.mjs";

const axe = readFileSync(new URL("../../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const screenshots = process.env.INTELLILEARN_TEST_SCREENSHOTS;
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function verifyDashboardBrowser({ admin, teacher, student, peer, placement, recruiter, assignment, expected }) {
  await withBrowser(async ({ command, evaluate, waitText, waitFor, useSession }) => {
    const assets = new Set();
    const accessibilityIssues = [];
    async function size(width, height) {
      await command("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    }
    async function checkLayout() {
      assert.ok(await evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"), "Page overflowed the viewport");
      assert.equal(await evaluate("document.querySelectorAll('h1').length"), 1);
    }
    async function navigate(path, heading) {
      await command("Page.navigate", { url: origin + path });
      await waitText("h1", heading);
      await evaluate("document.fonts.ready.then(() => true)");
      await checkLayout();
      const html = await evaluate("document.documentElement.innerHTML");
      assert.ok(!html.includes(secret));
      if (process.env.INTELLILEARN_ML_TOKEN) assert.ok(!html.includes(process.env.INTELLILEARN_ML_TOKEN));
      const scripts = await evaluate("[...document.scripts].map(s => s.src).filter(src => src.startsWith(location.origin))");
      scripts.forEach((asset) => assets.add(asset));
    }
    async function capture(name) {
      if (!screenshots) return;
      mkdirSync(screenshots, { recursive: true });
      const { cssContentSize, cssLayoutViewport } = await command("Page.getLayoutMetrics");
      const { data } = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: cssLayoutViewport.clientWidth, height: cssContentSize.height, scale: 1 },
      });
      writeFileSync(join(screenshots, name + ".png"), Buffer.from(data, "base64"));
    }
    async function accessibility(label) {
      await evaluate(axe);
      const issues = await evaluate(
        "axe.run(document, { runOnly: " + JSON.stringify(tags) + " }).then(report => report.violations.map(issue => ({ id: issue.id, nodes: issue.nodes.map(node => node.target) })))",
      );
      if (issues.length) accessibilityIssues.push({ label, issues });
    }
    const click = (selector) => evaluate(
      "(() => { const element = document.querySelector(" + JSON.stringify(selector) + "); element.focus(); element.click(); })()",
    );
    async function key(key, code, virtualCode) {
      const options = { key, code, windowsVirtualKeyCode: virtualCode, nativeVirtualKeyCode: virtualCode };
      await command("Input.dispatchKeyEvent", { type: "keyDown", ...options, ...(key === "Enter" ? { text: "\r", unmodifiedText: "\r" } : {}) });
      await command("Input.dispatchKeyEvent", { type: "keyUp", ...options });
    }
    async function theme(value) {
      await evaluate("(() => { const input = document.querySelector('select[aria-label=Appearance], label:has(select) select');" +
        " input.value = " + JSON.stringify(value) + "; input.dispatchEvent(new Event('change', { bubbles: true })); })()");
      await waitFor(() => evaluate("document.documentElement.dataset.theme === " + JSON.stringify(value)), "appearance preference");
    }

    await size(1440, 960);
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
    await navigate("/", "A clearer view of your academic progress");
    await capture("01-landing");
    await accessibility("Public landing");
    await navigate("/auth/login", "Sign in");
    await capture("02-login");
    await accessibility("Sign in");
    const loginControls = () => evaluate("(() => { const button = document.querySelector('main button[type=submit]'); return { disabled: button.disabled, opacity: getComputedStyle(button).opacity, busy: button.form.getAttribute('aria-busy') }; })()");
    await evaluate("(() => { const realFetch = window.fetch; window.fetch = (input, init) => input === '/api/auth/login' ? new Promise(resolve => { window.finishFixtureSignIn = () => { window.fetch = realFetch; resolve(new Response(JSON.stringify({ error: { message: 'Fixture response' } }), { status: 401, headers: {'content-type': 'application/json'} })); }; }) : realFetch(input, init); const form = document.querySelector('main form'); form.elements.email.value = 'browser-check@example.test'; form.elements.password.value = 'browser-fixture-password'; form.requestSubmit(); })()");
    await waitFor(async () => (await loginControls()).disabled, "disabled sign-in during submission");
    assert.deepEqual(await loginControls(), { disabled: true, opacity: "1", busy: "true" });
    await evaluate("window.finishFixtureSignIn()");
    await waitFor(async () => !(await loginControls()).disabled, "re-enabled sign-in after failure");
    await waitText("main [role=alert]", "Fixture response");
    await navigate("/auth/login", "Sign in");
    await click('button[aria-label="Show password"]');
    assert.equal(await evaluate("document.querySelector('input[name=password]').type"), "text");
    await click('button[aria-label="Hide password"]');
    assert.equal(await evaluate("document.querySelector('input[name=password]').type"), "password");
    await theme("dark");
    await capture("20-dark-login");
    await accessibility("Sign in dark");
    await navigate("/", "A clearer view of your academic progress");
    assert.equal(await evaluate("document.documentElement.dataset.theme"), "dark");
    await accessibility("Public landing dark");
    await theme("system");
    for (const [path, heading, file] of [
      ["register-student", "Student registration", "17-registration"],
      ["verify", "Verify your email", "18-email-verification"],
      ["forgot-password", "Forgot your password?", "19-password-recovery"],
    ]) {
      await navigate("/auth/" + path, heading);
      await capture(file);
      await accessibility(heading);
    }

    await useSession(student);
    await navigate("/account/student", "Student overview");
    await waitText("main", "FR16-ZERO");
    assert.ok((await evaluate("document.querySelector('table:has(caption)').textContent")).length);
    const attendance = await evaluate("Array.from(document.querySelectorAll('table')).find(table => table.caption?.textContent === 'Released attendance by subject').innerText");
    assert.match(attendance, /FR02-SUBJECT\s+1 \/ 5\s+20%/);
    assert.match(attendance, /FR02-ELECTIVE\s+3 \/ 4\s+75%/);
    assert.match(attendance, /FR16-ZERO\s+0 \/ 0\s+No sessions expected/);
    const bars = await evaluate("Array.from(document.querySelectorAll('table:has(caption) [aria-hidden=true] > div')).map(bar => bar.style.width)");
    assert.deepEqual(bars, ["75%", "20%"]);
    const academicSummary = await evaluate("Array.from(document.querySelectorAll('main dl')).find(dl => dl.textContent.includes('Official CGPA')).innerText");
    assert.match(academicSummary, /Official CGPA\s+7\.25 \/ 10/);
    assert.match(academicSummary, /Official SGPA\s+3\.2 \/ 4/);
    assert.match(academicSummary, /Registered subjects\s+3/);
    assert.match(academicSummary, /Released attendance\s+44\.44%\s+4 \/ 9 released sessions/);
    const studentText = await evaluate("document.querySelector('main').innerText");
    for (const visible of ["7.25", "3.2", "Fixture skill", "0 / 40.5", "Division A"]) assert.ok(studentText.includes(visible));
    assert.ok(!studentText.includes("Fixture Academic peer"));
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('aside nav a')).map(link => link.innerText)"),
      ["Overview", "Academic profile", "Weak areas", "Personalized Learning", "AI Tutor", "Performance prediction"]);
    const profileAction = 'main header a[href="/account/student/academics"]';
    const buttonState = () => evaluate("(() => { const link = document.querySelector(" + JSON.stringify(profileAction) +
      "); const style = getComputedStyle(link); return [style.color, style.backgroundColor, style.opacity, style.outlineStyle]; })()");
    assert.deepEqual((await buttonState()).slice(0, 3), ["rgb(255, 255, 255)", "rgb(53, 72, 181)", "1"]);
    const bounds = await evaluate("document.querySelector(" + JSON.stringify(profileAction) + ").getBoundingClientRect().toJSON()");
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: bounds.x + 5, y: bounds.y + 5 });
    assert.equal((await buttonState())[1], "rgb(41, 58, 150)");
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
    await key("Tab", "Tab", 9);
    await evaluate("document.querySelector(" + JSON.stringify(profileAction) + ").focus()");
    assert.equal((await buttonState())[3], "solid");
    await evaluate("document.activeElement.blur()");
    await capture("03-student");
    await accessibility("Student overview light");

    await click('#workspace-account-controls');
    await theme("dark");
    await key("Escape", "Escape", 27);
    assert.deepEqual((await buttonState()).slice(0, 3), ["rgb(20, 32, 77)", "rgb(168, 180, 255)", "1"]);
    await capture("08-dark-student");
    await accessibility("Student overview dark");
    await command("Page.reload");
    await waitText("h1", "Student overview");
    assert.equal(await evaluate("document.documentElement.dataset.theme"), "dark");
    await waitText("main", "FR16-ZERO");
    await click('#workspace-account-controls');
    await theme("system");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
    assert.equal(await evaluate("getComputedStyle(document.body).backgroundColor"), "rgb(15, 21, 35)");
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
    assert.equal(await evaluate("getComputedStyle(document.body).backgroundColor"), "rgb(245, 247, 251)");
    await key("Escape", "Escape", 27);

    await size(834, 1080);
    await checkLayout();
    assert.deepEqual((await buttonState()).slice(0, 3), ["rgb(255, 255, 255)", "rgb(53, 72, 181)", "1"]);
    await capture("11-tablet-student");
    await size(390, 844);
    await checkLayout();
    await capture("09-mobile-student");
    await waitFor(() => evaluate("(() => { const trigger = document.querySelector('header button[aria-haspopup=dialog]'); trigger.focus(); return document.activeElement === trigger; })()"), "mobile navigation trigger focus");
    await key("Enter", "Enter", 13);
    await waitFor(() => evaluate("document.querySelector('dialog').open"), "keyboard-opened mobile navigation");
    assert.ok(await evaluate("document.querySelector('dialog').contains(document.activeElement)"));
    for (let i = 0; i < 4; i++) {
      await key("Tab", "Tab", 9);
      assert.ok(await evaluate("document.querySelector('dialog').contains(document.activeElement) || document.activeElement === document.body"));
    }
    await capture("12-mobile-navigation");
    await accessibility("Mobile navigation drawer");
    await key("Escape", "Escape", 27);
    await waitFor(() => evaluate("document.activeElement.getAttribute('aria-label') === 'Open navigation'"), "drawer focus return");
    await key("Enter", "Enter", 13);
    await waitFor(() => evaluate("document.querySelector('dialog').open"), "reopened mobile navigation");
    await click('dialog nav a[href="/account/student/academics"]');
    await waitText("h1", "Academic profile");
    await waitText("main", "Fixture skill");
    assert.equal(await evaluate("document.querySelector('dialog').open"), false);
    await capture("13-student-academic-profile");
    await size(320, 740);
    await checkLayout();

    await navigate("/account/student/predictions", "Performance prediction");
    await waitText("main", "No compatible validated model is available for this subject");
    await waitText("main", "No forecasts have been saved");
    assert.ok(!(await evaluate("document.querySelector('main').innerText")).includes("estimated final subject mark"));
    await accessibility("Student forecast unavailable");

    await useSession(peer);
    await navigate("/account/student", "Student overview");
    await waitText("main", "No released attendance records");
    assert.ok(!(await evaluate("document.querySelector('main').innerText")).includes("7.25"));

    await size(1440, 960);
    await useSession(teacher);
    await navigate("/account/teacher?allocation=" + assignment, "Teacher overview");
    await waitText("main", "Fixture Academic student");
    assert.ok(!(await evaluate("document.querySelector('main').innerText")).includes("Fixture Academic peer"));
    const teachingSummary = await evaluate("document.querySelector('main dl').innerText");
    assert.match(teachingSummary, /Current allocations\s+1/);
    assert.match(teachingSummary, /Assigned subjects\s+1/);
    assert.match(teachingSummary, /Registered students\s+1/);
    assert.match(teachingSummary, /My records awaiting review\s+1/);
    await capture("04-teacher");
    await accessibility("Teacher overview");
    await navigate("/account/teacher/academics?allocation=" + assignment, "Manage academic records");
    await waitText("main", "Fixture Academic student");
    assert.equal(await evaluate("document.querySelector('main select').value"), assignment);
    await capture("14-teacher-academic-records");

    await useSession(admin);
    await navigate("/account/administrator", "Administrator overview");
    await waitText("main", "Fixture academic session");
    const adminPanels = await evaluate("Object.fromEntries(Array.from(document.querySelectorAll('main section')).map(section => [section.querySelector('h2')?.innerText, section.innerText]))");
    for (const [label, count] of Object.entries(expected.accounts)) {
      assert.match(adminPanels["Operations summary"], new RegExp(label + "\\s+" + count + "\\b"));
    }
    for (const [label, count] of Object.entries(expected.drafts)) {
      assert.match(adminPanels["Draft records"], new RegExp(label + "\\s+" + count + "\\b"));
    }
    await capture("05-administrator");
    await accessibility("Administrator overview");
    await navigate("/account/administrator/prediction-models", "Prediction models");
    await waitText("main", "No models have been staged");
    await accessibility("Administrator model management");
    await navigate("/account/administrator?offset=0&done=approve", "Manage accounts");
    assert.equal(await evaluate("location.pathname + location.search"), "/account/administrator/accounts?offset=0&done=approve");
    await waitText("main", "Account approved.");
    await capture("15-account-management");
    await navigate("/account/administrator/institution/subjects", "Institutional management");
    await waitText("main", "FR02-SUBJECT");
    await capture("10-institutional-management");
    await navigate("/account/administrator/students", "Manage student academics");
    await waitText("main", "Student profiles");
    await capture("16-administrator-academics");

    for (const [session, slug, label, artifact] of [
      [placement, "placement-officer", "Placement Officer", "06-placement-officer"],
      [recruiter, "recruiter", "Recruiter", "07-recruiter"],
    ]) {
      await useSession(session);
      await navigate("/account/" + slug, label + " overview");
      await waitText("main", "Active");
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('aside nav a')).map(link => link.innerText)"), ["Overview"]);
      const body = await evaluate("document.querySelector('main').innerText");
      assert.doesNotMatch(body, /FR02|Academic student|Draft records/);
      await capture(artifact);
      await accessibility(label + " overview");
    }
    assert.deepEqual(accessibilityIssues, [], "Dashboard axe results");
    for (const asset of assets) {
      const response = await globalThis.fetch(asset);
      assert.ok(response.ok);
      const script = await response.text();
      assert.ok(!script.includes(secret));
      if (process.env.INTELLILEARN_ML_TOKEN) assert.ok(!script.includes(process.env.INTELLILEARN_ML_TOKEN));
    }
  });
}
