/* Run with Node and Playwright available through NODE_PATH. No app dependencies. */
const { chromium } = require("playwright");
const { createServer } = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const assert = require("node:assert/strict");

(async () => {
    const root = path.resolve(__dirname, "..");
    const server = createServer((req, res) => {
        const file = path.resolve(root, "." + decodeURIComponent(req.url.split("?")[0] === "/" ? "/index.html" : req.url.split("?")[0]));
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
            res.writeHead(404).end(); return;
        }
        const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".webp": "image/webp", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".svg": "image/svg+xml" };
        res.setHeader("Content-Type", types[path.extname(file)] || "application/octet-stream");
        fs.createReadStream(file).pipe(res);
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    let browser;
    try {
        browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : {}) });
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        const url = "http://127.0.0.1:" + server.address().port + "/index.html";
        // Hold the deferred script to inspect the initial, CSS-only frame.
        let releaseScript;
        const scriptGate = new Promise(resolve => { releaseScript = resolve; });
        await page.route("**/assets/entry.js", async route => {
            await scriptGate;
            await route.continue();
        }, { times: 1 });
        try {
            await page.goto(url, { waitUntil: "commit" });
            await page.waitForFunction(() => document.querySelectorAll(".memory-line").length === 5 && document.styleSheets.length > 0);
            assert.equal(await page.locator(".has-motion").count(), 0);
            assert.deepEqual(await page.locator(".memory-line").evaluateAll(lines => lines.map(line => getComputedStyle(line).opacity)), Array(5).fill("0"));
        } finally {
            releaseScript();
        }
        await page.waitForLoadState("domcontentloaded");
        await page.waitForFunction(() => document.querySelector(".scene").naturalWidth > 0);
        assert.equal(await page.locator("#entry-title").evaluate(el => getComputedStyle(el).opacity), "0");
        await page.mouse.move(1400, 850);
        await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector(".scenes")).transform).m41 > 4);
        assert.ok(await page.locator(".scenes").evaluate(el => {
            const bounds = el.getBoundingClientRect();
            return bounds.left <= 0 && bounds.top <= 0 && bounds.right >= innerWidth && bounds.bottom >= innerHeight;
        }), "Background sway must not expose image edges");
        await page.mouse.move(-5, -5);
        await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector(".scenes")).transform).m41 === 0);
        await page.waitForFunction(() => document.querySelectorAll(".memory-line.is-visible").length === 1);
        assert.match(await page.locator(".memory-line.is-visible").textContent(), /我曾见过/);
        assert.equal(await page.locator(".memory-line.is-visible .memory-en").count(), 1);
        assert.equal(await page.locator(".start-hint").evaluate(el => getComputedStyle(el).opacity), "0");
        const snapshots = path.join(os.tmpdir(), "wisteria-entry-preview");
        fs.mkdirSync(snapshots, { recursive: true });

        assert.equal(await page.locator("main button:visible:not(#entry-music), main canvas").count(), 0);
        await page.waitForFunction(() => document.querySelector("#entry-audio").readyState >= 1 || !document.querySelector("#entry-music").hidden);
        const musicButton = page.locator("#entry-music");
        const isPlaying = () => page.locator("#entry-audio").evaluate(el => !el.paused);
        if (await isPlaying()) await musicButton.click();
        await musicButton.click();
        await page.waitForFunction(() => document.querySelector("#entry-audio").currentTime > 0);
        assert.equal(await musicButton.evaluate(el => el.classList.contains("is-playing")), true);
        await musicButton.click();
        assert.equal(await isPlaying(), false);
        await page.waitForFunction(() => !document.querySelector("#entry-music").classList.contains("is-playing"));
        assert.equal(page.url(), url, "Music control must not navigate");
        await page.mouse.move(500, 400);
        await page.mouse.down();
        await page.mouse.move(850, 430, { steps: 15 });
        await page.mouse.up();
        await page.waitForTimeout(1300);
        assert.equal(page.url(), url, "Dragging must not navigate");
        await page.waitForFunction(() => document.querySelectorAll(".memory-line.is-visible").length === 5);
        assert.equal(await page.locator(".quotes-complete").count(), 0);
        await page.waitForFunction(() => document.querySelector(".quotes-complete"));
        assert.equal(await page.locator("#entry-title").evaluate(el => getComputedStyle(el).animationName), "title-reveal");
        assert.equal(await page.locator(".start-hint").evaluate(el => getComputedStyle(el).opacity), "0");
        await page.waitForFunction(() => document.querySelector(".title-complete"));
        await page.waitForFunction(() => getComputedStyle(document.querySelector(".start-hint")).opacity === "1");

        await page.screenshot({ path: path.join(snapshots, "desktop.png") });

        for (const [width, height] of [[1920,1080],[1366,768],[768,1024],[390,844],[320,568],[844,390]]) {
            await page.setViewportSize({ width, height });
            const layout = await page.evaluate(() => {
                const bounds = ["#entry-title", ".memory-field"].map(selector => {
                    const element = document.querySelector(selector);
                    if (getComputedStyle(element).display === "none") return true;
                    const rect = element.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= innerWidth + 1 && rect.top >= 0 && rect.bottom <= innerHeight + 1;
                });
                const quotes = document.querySelector(".memory-field").getBoundingClientRect();
                const title = document.querySelector(".title-system").getBoundingClientRect();
                const lines = [...document.querySelectorAll(".memory-line")].map(el => el.getBoundingClientRect());
                const ordered = lines.every((line, i) => i === 0 || line.top >= lines[i - 1].bottom);
                return { fits: bounds.every(Boolean), noOverlap: quotes.bottom <= title.top, ordered, noOverflow: document.documentElement.scrollWidth === innerWidth && document.documentElement.scrollHeight === innerHeight };
            });
            assert.ok(layout.fits && layout.noOverflow && layout.noOverlap && layout.ordered, "Viewport must fit: " + width + "x" + height + " " + JSON.stringify(layout));
            if (width === 390) await page.screenshot({ path: path.join(snapshots, "mobile.png") });
        }

        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.waitForFunction(() => getComputedStyle(document.querySelector("#entry-title")).animationName === "none" &&
            getComputedStyle(document.querySelector(".scenes")).transform === "none");
        await page.waitForFunction(() => document.querySelectorAll(".memory-line.is-visible").length === 5);
        assert.equal(await page.locator(".memory-line.is-visible").count(), 5);
        await musicButton.locator("svg").click();
        await page.waitForFunction(() => !document.querySelector("#entry-audio").paused);
        const initialVolume = await page.locator("#entry-audio").evaluate(el => el.volume);
        assert.ok(initialVolume > 0);
        await page.locator("#entry-link").click();
        await page.waitForFunction(initial => {
            const audio = document.querySelector("#entry-audio");
            return !audio.paused && audio.volume > 0 && audio.volume < initial * .8;
        }, initialVolume);
        await page.waitForURL("**/main.html");
        await page.goBack();
        await page.waitForSelector(".entry:not(.started)");

        // Multiple scenes and a missing image exercise the same public configuration.
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.route("**/assets/entry-scenes.js", route => route.fulfill({
            contentType: "text/javascript",
            body: 'window.WISTERIA_SCENES = [{src:"assets/tears-in-rain-expanded.jpg"}, {src:"assets/absent-test-image.jpg"}, {src:"assets/tears-in-rain-login.png"}];'
        }));
        await page.clock.install();
        const missingImage = page.waitForResponse("**/assets/absent-test-image.jpg");
        await page.goto(url);
        await missingImage;
        await page.clock.runFor(15500);
        await page.waitForFunction(() => document.querySelector(".scene.is-active").src.endsWith("tears-in-rain-login.png"));
        assert.equal(await page.locator(".scene.is-active").evaluate(el => el.complete && el.naturalWidth > 0), true);
        await page.clock.runFor(7500);
        await page.waitForFunction(() => document.querySelector(".scene.is-active").src.endsWith("tears-in-rain-expanded.jpg"));
        assert.equal(await page.locator(".memory-line.is-visible").count(), 5, "Completed quotes must remain visible");
        assert.deepEqual(errors, []);

        const restricted = await browser.newPage({ reducedMotion: "reduce" });
        await restricted.addInitScript(() => {
            Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage unavailable"); } });
            Object.defineProperty(window, "sessionStorage", { get() { throw new Error("Storage unavailable"); } });
            HTMLMediaElement.prototype.play = () => Promise.reject(new Error("Audio unavailable"));
        });
        await restricted.goto(url);
        await restricted.keyboard.press("Enter");
        await restricted.waitForURL("**/main.html");
        console.log("PASS: minimal UI, ordered quotes, drag/click, keyboard, six viewports, reduced motion and carousel fallback.");
        console.log("Screenshots: " + snapshots);
    } finally {
        await browser?.close();
        server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
