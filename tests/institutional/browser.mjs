import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { origin, secret } from "../authentication/fixtures.mjs";
import { dayOffset } from "./fixtures.mjs";

const { fetch, WebSocket } = globalThis;

async function waitFor(check, label) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await check()) return;
    await setTimeout(120);
  }
  assert.fail("Browser did not reach " + label);
}

function devTools(socket) {
  let id = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    const request = pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  socket.addEventListener("close", () => {
    for (const request of pending.values()) request.reject(new Error("Browser closed before it responded."));
    pending.clear();
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const commandId = ++id;
    pending.set(commandId, { resolve, reject });
    socket.send(JSON.stringify({ id: commandId, method, params }));
  });
}

export async function withBrowser(run) {
    const binary = process.env.INTELLILEARN_TEST_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
    assert.ok(existsSync(binary), "Set INTELLILEARN_TEST_CHROME to the installed Chromium browser.");
    const profile = mkdtempSync(join(process.env.INTELLILEARN_TEST_WORKDIR, "browser-"));
    const browser = spawn(binary, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--disable-background-networking", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank",
    ], { windowsHide: true, stdio: "ignore" });
    const portFile = join(profile, "DevToolsActivePort");
    let socket;
    try {
      await waitFor(() => existsSync(portFile), "Chrome debug listener");
      const port = Number(readFileSync(portFile, "utf8").split(/\r?\n/)[0]);
      assert.ok(port > 0);
      const pages = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
      const target = pages.find((page) => page.type === "page");
      assert.ok(target);
      socket = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        socket.addEventListener("open", resolve, { once: true });
        socket.addEventListener("error", reject, { once: true });
      });
      const command = devTools(socket);
      const evaluate = async (expression) => {
        const result = await command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "Browser evaluation failed");
        return result.result.value;
      };
      const waitText = async (selector, text) => {
        try {
          await waitFor(() => evaluate("document.querySelector(" + JSON.stringify(selector) + ")?.textContent.includes(" + JSON.stringify(text) + ")"), text);
        } catch (error) {
          const page = await evaluate("({ path: location.pathname + location.search, text: document.querySelector('main')?.innerText.slice(0, 420) })");
          throw new Error(error.message + ": " + JSON.stringify(page), { cause: error });
        }
      };
      const click = (selector, text) => evaluate(
        "[...document.querySelectorAll(" + JSON.stringify(selector) + ")].find(e => e.textContent.trim() === " +
        JSON.stringify(text) + ").click()",
      );
      const setValue = (selector, value) => evaluate(
        "(() => { const input = document.querySelector(" + JSON.stringify(selector) +
        "); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, " + JSON.stringify(value) +
        "); input.dispatchEvent(new Event('input', { bubbles: true })); })()",
      );
      async function useSession(session) {
        await command("Network.enable");
        await command("Network.clearBrowserCookies");
        await command("Network.setCookies", {
          cookies: [...session.cookies].map(([name, value]) => ({ name, value, url: origin, httpOnly: true, sameSite: "Lax" })),
        });
      }
      await command("Page.enable");
      await command("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await run({ command, evaluate, waitText, waitFor, click, setValue, useSession });
    } finally {
      socket?.close();
      if (browser.pid && browser.exitCode === null) {
        spawnSync("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { windowsHide: true });
      }
    }
}

export async function testBrowser(t, { admin, teacher, date }) {
  await t.test("Headless Chrome at mobile width exercises filtering, validation, confirmations and Teacher access", () =>
    withBrowser(async ({ command, evaluate, waitText, click, setValue, useSession }) => {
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
