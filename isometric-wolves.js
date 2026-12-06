(() => {
  const canvas = document.querySelector("#wolf-canvas");
  const poster = document.querySelector("#wolf-poster");
  const pause = document.querySelector("#wolf-pause");
  const status = document.querySelector("#wolf-status");
  const choices = [...document.querySelectorAll("[data-action], [data-direction]")];
  const actions = choices.filter(button => button.dataset.action);
  const defaultRepeatCount = 4;
  const repeatCountByAction = { Howl: 1, Hurt: 2, Death: 2 };
  const hurtGapMs = 1100;
  const ctx = canvas.getContext("2d");
  const cache = new Map();
  let action = "Idle";
  let direction = "SE";
  let paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let elapsed = 0;
  let lastTime;
  let lastFrame = -1;
  let request = 0;
  let active;
  let data;

  function loadClip(clip) {
    if (cache.has(clip.url)) {
      const recent = cache.get(clip.url);
      cache.delete(clip.url);
      cache.set(clip.url, recent);
      return recent;
    }
    const image = new Image();
    image.src = clip.url;
    const pending = image.decode().then(() => image).catch(error => {
      cache.delete(clip.url);
      throw error;
    });
    cache.set(clip.url, pending);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
    return pending;
  }

  function draw() {
    if (!active) return;
    const { clip, image, firstEnd, loopStart, repeatDuration } = active;
    let remaining = elapsed < firstEnd
      ? elapsed
      : loopStart + (elapsed - firstEnd) % repeatDuration;
    let index = 0;
    while (index + 1 < clip.durations.length && remaining >= clip.durations[index]) {
      remaining -= clip.durations[index++];
    }
    if (index === lastFrame) return;
    lastFrame = index;
    ctx.clearRect(0, 0, data.width, data.height);
    ctx.drawImage(image, index % clip.columns * data.width,
      Math.floor(index / clip.columns) * data.height,
      data.width, data.height, 0, 0, data.width, data.height);
  }

  function frame(now) {
    if (active && !paused && !document.hidden && lastTime !== undefined) elapsed += now - lastTime;
    lastTime = now;
    if (active && elapsed >= active.totalDuration) {
      const current = actions.findIndex(button => button.dataset.action === action);
      action = actions[(current + 1) % actions.length].dataset.action;
      select();
    } else {
      draw();
    }
    requestAnimationFrame(frame);
  }

  async function select() {
    const key = action + "-" + direction;
    const revision = ++request;
    const clip = data.clips[key];
    active = undefined;
    const label = actions.find(button => button.dataset.action === action).textContent;
    const gap = action === "Hurt" ? hurtGapMs : 0;
    status.textContent = "Loading " + label + " · " + direction + "…";
    for (const button of choices) {
      button.setAttribute("aria-pressed", String(button.dataset.action === action || button.dataset.direction === direction));
    }
    try {
      const image = await loadClip(clip);
      if (revision !== request) return;
      const loopStart = clip.loopStart ?? 0;
      const firstEnd = clip.loopEnd ?? (clip.sourceDuration + clip.replayHold + gap);
      const repeatDuration = firstEnd - loopStart;
      const repeatCount = repeatCountByAction[action] ?? defaultRepeatCount;
      const totalDuration = action === "Running"
        ? Infinity
        : firstEnd + (repeatCount - 1) * repeatDuration - gap;
      active = { clip, image, loopStart, firstEnd, repeatDuration, totalDuration };
      elapsed = 0;
      lastFrame = -1;
      lastTime = undefined;
      draw();
      canvas.hidden = false;
      poster.hidden = true;
      canvas.dataset.clip = key;
      status.textContent = label + " · " + direction;
    } catch {
      if (revision !== request) return;
      delete canvas.dataset.clip;
      canvas.hidden = true;
      poster.hidden = false;
      status.textContent = "Preview unavailable. Choose a movement or direction to retry.";
    }
  }

  function updatePause() {
    pause.textContent = paused ? "Play" : "Pause";
    pause.setAttribute("aria-pressed", String(paused));
    lastTime = undefined;
  }

  async function init() {
    const response = await fetch(canvas.dataset.playback);
    if (!response.ok) throw new Error("Playback manifest unavailable");
    data = await response.json();
    canvas.width = data.width;
    canvas.height = data.height;
    pause.disabled = false;
    pause.addEventListener("click", () => {
      paused = !paused;
      updatePause();
    });
    document.addEventListener("visibilitychange", () => { lastTime = undefined; });
    updatePause();
    for (const button of choices) {
      button.disabled = false;
      button.addEventListener("click", () => {
        action = button.dataset.action ?? action;
        direction = button.dataset.direction ?? direction;
        select();
      });
    }
    requestAnimationFrame(frame);
    await select();
  }

  init().catch(() => {
    status.textContent = "The animation preview could not load.";
  });
})();
