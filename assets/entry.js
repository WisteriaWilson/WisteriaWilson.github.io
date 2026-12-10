(() => {
    "use strict";
    const entry = document.getElementById("entry-screen");
    const sceneStage = entry.querySelector(".scenes");
    const memoryLines = [...document.querySelectorAll(".memory-line")];
    const lastMemory = memoryLines.at(-1);
    document.getElementById("entry-title").addEventListener("animationend", event => {
        if (event.animationName === "title-reveal") entry.classList.add("title-complete");
    });
    lastMemory.addEventListener("transitionend", event => {
        if (event.propertyName === "transform" && lastMemory.classList.contains("is-visible")) {
            entry.classList.add("quotes-complete");
        }
    });
    const layers = [...document.querySelectorAll(".scene")];
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    const canSway = matchMedia("(any-hover: hover) and (any-pointer: fine)");
    const configured = Array.isArray(window.WISTERIA_SCENES) ? window.WISTERIA_SCENES : [];
    const scenes = configured.filter(scene => scene && typeof scene.src === "string" && scene.src.trim());
    if (!scenes.length) scenes.push({ src: layers[0].getAttribute("src"), label: "Memory study" });
    let starting = false;
    let navigationTimer = 0;
    let musicFade = 0;
    let volumeBeforeFade;
    let frameId = 0;
    let lastFrame = 0;
    let sceneTime = 0;
    let quoteTime = 0;
    let quoteIndex = -1;
    let sceneIndex = 0;
    let layerIndex = 0;
    let switching = false;
    let preload = null;
    const failedScenes = new Set();
    const link = document.getElementById("entry-link");
    const motionEnabled = () => !starting && !document.hidden && !reducedMotion.matches;
    let down;
    let dragged = false;
    const music = document.getElementById("entry-audio");
    const musicButton = document.getElementById("entry-music");
    const musicLabel = document.getElementById("entry-music-label");
    const musicSource = window.WISTERIA_ENTRY_MUSIC;
    let musicMuted = false;
    try {
        musicMuted = localStorage.getItem("wisteria.audio.muted") === "true";
        const volume = Number.parseFloat(localStorage.getItem("wisteria.audio.volume"));
        if (Number.isFinite(volume)) music.volume = Math.max(0, Math.min(1, volume));
    } catch {}

    function updateMusicButton() {
        musicButton.classList.toggle("is-playing", !music.paused);
        musicLabel.firstChild.textContent = music.paused ? "播放 " : "暂停 ";
    }

    function stopMusic() {
        clearInterval(musicFade);
        music.pause();
        if (volumeBeforeFade !== undefined) {
            music.volume = volumeBeforeFade;
            volumeBeforeFade = undefined;
        }
    }

    function fadeOutMusic(duration) {
        volumeBeforeFade = music.volume;
        const start = performance.now();
        musicFade = setInterval(() => {
            const remaining = Math.max(0, 1 - (performance.now() - start) / duration);
            music.volume = volumeBeforeFade * remaining ** 2;
        }, 16);
    }

    function playMusic() {
        if (!musicButton.hidden && !starting) void music.play().catch(updateMusicButton);
    }

    if (typeof musicSource === "string" && musicSource.trim()) {
        music.src = musicSource;
        musicButton.hidden = false;
        updateMusicButton();
        music.addEventListener("play", updateMusicButton);
        music.addEventListener("pause", updateMusicButton);
        music.addEventListener("error", () => { musicButton.hidden = true; });
        musicButton.addEventListener("click", () => {
            if (starting) return;
            if (music.paused) playMusic();
            else music.pause();
        });
        if (!musicMuted) playMusic();
    }

    function resetSway() {
        sceneStage.style.removeProperty("--sway-x");
        sceneStage.style.removeProperty("--sway-y");
    }

    function enter(event) {
        if (musicButton.contains(event.target)) return;
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (starting || (event.type === "click" && event.detail > 0 && dragged)) return;
        starting = true;
        const fading = !music.paused && !music.muted && music.volume > 0;
        if (fading) fadeOutMusic(800);
        entry.classList.add("started");
        syncMotion();
        navigationTimer = setTimeout(() => {
            stopMusic();
            location.href = link.href;
        }, reducedMotion.matches && !fading ? 0 : 850);
    }

    entry.addEventListener("click", enter);
    window.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.repeat && event.target !== link && event.target !== musicButton) enter(event);
    });

    function loadImage(index) {
        const image = new Image();
        image.decoding = "async";
        return new Promise(resolve => {
            const timeout = setTimeout(() => finish(null), 12000);
            const finish = result => {
                clearTimeout(timeout);
                image.onload = image.onerror = null;
                resolve(result);
            };
            image.onload = async () => {
                try { await image.decode(); } catch {}
                finish(image);
            };
            image.onerror = () => finish(null);
            image.src = scenes[index].src;
        });
    }

    function nextScene() {
        for (let offset = 1; offset < scenes.length; offset++) {
            const next = (sceneIndex + offset) % scenes.length;
            if (!failedScenes.has(next)) return next;
        }
        return sceneIndex;
    }

    function warmNextScene() {
        const index = nextScene();
        preload = index === sceneIndex ? null : { index, image: loadImage(index) };
    }

    async function advanceScene() {
        if (switching || !preload) return;
        switching = true;
        const pending = preload;
        const image = await pending.image;
        if (!image) {
            failedScenes.add(pending.index);
            warmNextScene();
        } else if (motionEnabled()) {
            const nextLayer = 1 - layerIndex;
            layers[nextLayer].src = image.src;
            layers[nextLayer].style.objectPosition = scenes[pending.index].position || "50% 50%";
            layers[nextLayer].classList.add("is-active");
            layers[layerIndex].classList.remove("is-active");
            layerIndex = nextLayer;
            sceneIndex = pending.index;
            warmNextScene();
        }
        switching = false;
    }

    async function prepareScenes() {
        const first = await loadImage(0);
        if (first) {
            layers[0].src = first.src;
            layers[0].style.objectPosition = scenes[0].position || "50% 50%";
        } else {
            failedScenes.add(0);
        }
        warmNextScene();
    }

    function updateMemory(delta) {
        if (quoteIndex >= memoryLines.length - 1) return;
        quoteTime += delta;
        if (quoteTime >= (quoteIndex < 0 ? 800 : 1700)) {
            quoteIndex += 1;
            memoryLines[quoteIndex].classList.add("is-visible");
            quoteTime = 0;
        }
    }

    function frame(now) {
        if (!motionEnabled()) { frameId = 0; return; }
        if (!lastFrame) lastFrame = now;
        const elapsed = now - lastFrame;
        // Only update the quote and slideshow clocks while the page is visible.
        if (elapsed >= 1000 / 30) {
            lastFrame = now;
            const delta = Math.min(elapsed, 100);
            updateMemory(delta);
            sceneTime += delta;
            if (sceneTime >= 7000) {
                sceneTime = 0;
                void advanceScene();
            }
        }
        if (quoteIndex < memoryLines.length - 1 || preload || switching) frameId = requestAnimationFrame(frame);
    }

    function syncMotion() {
        cancelAnimationFrame(frameId);
        lastFrame = 0;
        if (!motionEnabled()) resetSway();
        if (reducedMotion.matches) {
            memoryLines.forEach(line => line.classList.add("is-visible"));
            quoteIndex = memoryLines.length - 1;
            entry.classList.add("quotes-complete", "title-complete");
        }
        if (motionEnabled()) frameId = requestAnimationFrame(frame);
    }

    entry.addEventListener("pointerdown", event => {
        if (!event.isPrimary || event.button !== 0) return;
        down = { id: event.pointerId, x: event.clientX, y: event.clientY };
        dragged = false;
    });
    window.addEventListener("pointermove", event => {
        if (down?.id === event.pointerId && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) dragged = true;
    });
    entry.addEventListener("pointermove", event => {
        if (event.pointerType !== "mouse" || !canSway.matches || !motionEnabled()) return;
        const bounds = entry.getBoundingClientRect();
        const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) - .5;
        const y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)) - .5;
        sceneStage.style.setProperty("--sway-x", `${(16 * x).toFixed(2)}px`);
        sceneStage.style.setProperty("--sway-y", `${(12 * y).toFixed(2)}px`);
    }, { passive: true });
    entry.addEventListener("pointerleave", resetSway);
    window.addEventListener("blur", resetSway);
    for (const type of ["pointerup", "pointercancel"]) {
        window.addEventListener(type, event => { if (event.pointerId === down?.id) down = null; });
    }
    document.addEventListener("visibilitychange", syncMotion);
    reducedMotion.addEventListener("change", syncMotion);
    window.addEventListener("pagehide", () => {
        stopMusic();
        cancelAnimationFrame(frameId);
        clearTimeout(navigationTimer);
    });
    window.addEventListener("pageshow", event => {
        if (!event.persisted) return;
        starting = dragged = false;
        entry.classList.remove("started");
        syncMotion();
    });
    entry.classList.add("has-motion");
    syncMotion();
    void prepareScenes().then(syncMotion);
})();
