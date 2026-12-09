import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";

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

export async function withLocalBrowser(run, { origin, workdir, chromePath }) {
    const binary = chromePath ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
    assert.ok(existsSync(binary), "Set INTELLILEARN_TEST_CHROME to the installed Chromium browser.");
    const profileRoot = resolve(workdir);
    const profile = mkdtempSync(join(profileRoot, "browser-"));
    const browser = spawn(binary, [
      "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
      "--disable-background-networking", "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank",
    ], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
    let startupError = "";
    browser.stderr.on("data", (chunk) => { startupError = (startupError + chunk).slice(-1000); });
    browser.on("error", (error) => { startupError = error.message; });
    const portFile = join(profile, "DevToolsActivePort");
    let socket;
    try {
      let port;
      try {
        await waitFor(() => {
          if (browser.exitCode !== null) throw new Error("Chromium exited before its local debugger was ready.");
          try {
            port = Number(readFileSync(portFile, "utf8").split(/\r?\n/)[0]);
            return Number.isInteger(port) && port > 0;
          } catch (error) {
            if (["ENOENT", "EBUSY", "EPERM"].includes(error.code)) return false;
            throw error;
          }
        }, "Chrome debug listener");
      } catch (error) {
        throw new Error(error.message + (startupError ? " " + startupError : ""), { cause: error });
      }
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
      if (dirname(profile) === profileRoot && basename(profile).startsWith("browser-")) {
        rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      }
    }
}

