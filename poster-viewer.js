const viewer = document.querySelector(".poster-viewer");
const stage = viewer.querySelector(".poster-stage");
const frame = viewer.querySelector(".poster-frame");
const sheet = viewer.querySelector(".poster-sheet");
const rotor = viewer.querySelector(".poster-rotor");
const target = viewer.querySelector(".poster-target");
const ending = viewer.querySelector(".poster-ending");
const hint = viewer.querySelector("#poster-hint");
const position = viewer.querySelector("output");
const [previous, next] = viewer.querySelectorAll(".book-viewer__controls button");
const previewButton = viewer.querySelector(".poster-preview");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

const workInProgress = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1273 1800"><rect width="100%" height="100%" fill="white"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Times New Roman, serif" font-size="54">work in progress</text></svg>';
const sources = [[1, null], [3, 4], [5, 6], [7, 8]];

function posterSource(number) {
  if (!number) return `data:image/svg+xml,${encodeURIComponent(workInProgress)}`;
  const path = `../строчков/web/${String(number).padStart(3, "0")}.webp`;
  return new URL(path, document.baseURI).href;
}

// 0 = folded, 1 = flipped, 2 = top third, 3 = whole sheet.
let progress = 0;
let destination = 0;
let animationFrame = 0;
let closing = false;
let yaw = 0;
let pitch = 0;
let spreadScale = 1;
let state = "closed";
let gesture = null;
let suppressClick = false;

function layer(name, parent) {
  const element = document.createElement("div");
  element.className = name;
  parent.append(element);
  return element;
}

// Each column has three connected panels. The second hinge moves with the first.
const columns = [0, 1].map(columnIndex => {
  const column = layer("poster-column", rotor);
  column.style.setProperty("--column", columnIndex ? "100%" : "0%");
  column.style.setProperty("--reverse-column", columnIndex ? "0%" : "100%");
  let parent = column;
  const panels = [0, 1, 2].map(row => {
    const panel = layer("poster-panel", parent);
    panel.style.setProperty("--row", row * 50 + "%");
    layer("poster-face", panel);
    layer("poster-face poster-face--back", panel);
    parent = panel;
    return panel;
  });
  return { column, panels };
});

function draw() {
  const flip = Math.min(progress, 1);
  const widthOpen = Math.min(1, Math.max(0, progress - 1));
  const heightOpen = Math.max(0, progress - 2);
  const scale = 1.7 + (spreadScale - 1.7) * widthOpen + (1 - spreadScale) * heightOpen;
  const centerX = 25 + 25 * widthOpen;
  const centerY = (1 + 2 * heightOpen) * 100 / 6;
  sheet.style.transform = `scale(${scale}) translate(${-centerX}%, ${-centerY}%)`;
  rotor.style.transformOrigin = `${centerX}% ${centerY}%`;
  rotor.style.transform = `rotateX(${pitch}deg) rotateY(${yaw - 180 * (flip - widthOpen)}deg)`;

  const right = columns[1].column;
  // The right panel forms the outside back of the folded packet.
  right.style.transform = `translateZ(${-.6 * (1 - widthOpen)}px) rotateY(${180 - 178 * widthOpen}deg)`;
  for (const { panels } of columns) {
    panels[1].hidden = heightOpen === 0;
    panels[1].style.transform = `rotateX(${-178 + 175 * heightOpen}deg)`;
    panels[2].style.transform = `rotateX(${177 - 172 * heightOpen}deg)`;
  }
}

function setState(value) {
  state = value;
  stage.dataset.state = value;
  const atEnd = state === "end";
  frame.hidden = atEnd;
  ending.hidden = !atEnd;
  previewButton.hidden = atEnd;
  previewButton.disabled = state === "moving";
  target.hidden = !["closed", "flipped", "spread"].includes(state);
  const action = {
    closed: "перевернуть плакат",
    flipped: "раскрыть на треть",
    spread: "раскрыть полностью"
  }[state];
  if (action) target.setAttribute("aria-label", action);
  if (state !== "moving") {
    hint.textContent = action ? `нажми, чтобы ${action}` :
      state === "open" ? "потяни, чтобы повернуть · коснись, чтобы увеличить" : "";
  }
}

function displayPoster(index) {
  destination = index;
  previous.disabled = index === 0;
  next.disabled = index === sources.length;
  const count = sources.length + 1;
  position.textContent = `${index + 1} / ${count}`;
  stage.setAttribute("aria-label", index === count - 1 ? "конец листалки" : `плакат ${index + 1}`);
  if (index === sources.length) {
    setState("end");
    return;
  }
  const [front, back] = sources[index];
  sheet.style.setProperty("--front", `url("${posterSource(front)}")`);
  sheet.style.setProperty("--back", `url("${posterSource(back)}")`);
  progress = yaw = pitch = 0;
  draw();
  setState("closed");
}

function animate(duration, update, finish) {
  cancelAnimationFrame(animationFrame);
  if (reduceMotion.matches || duration < 1) {
    update(1);
    draw();
    finish();
    return;
  }
  const start = performance.now();
  function tick(now) {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    update(t * t * (3 - 2 * t));
    draw();
    if (t < 1) animationFrame = requestAnimationFrame(tick);
    else finish();
  }
  animationFrame = requestAnimationFrame(tick);
}

function moveTo(step, finish) {
  const start = progress;
  setState("moving");
  animate(Math.abs(step - start) * 560, t => {
    progress = start + (step - start) * t;
  }, finish);
}

function unfold() {
  if (target.hidden) return;
  stage.focus({ preventScroll: true });
  const step = progress + 1;
  moveTo(step, () => setState(["closed", "flipped", "spread", "open"][step]));
}

function fold() {
  if (closing || state === "end") return;
  closing = true;
  gesture = null;
  setState("moving");
  function closeSheet() {
    moveTo(0, () => {
      // Paint the folded sheet before exchanging its artwork.
      requestAnimationFrame(() => {
        closing = false;
        displayPoster(destination);
      });
    });
  }
  const startYaw = ((yaw % 360 + 540) % 360) - 180;
  const startPitch = pitch;
  if (startYaw || startPitch) {
    animate(340, t => {
      yaw = startYaw * (1 - t);
      pitch = startPitch * (1 - t);
    }, closeSheet);
  } else closeSheet();
}

function navigate(direction) {
  destination = Math.max(0, Math.min(sources.length, destination + direction));
  previous.disabled = destination === 0;
  next.disabled = destination === sources.length;
  if (state === "closed" || state === "end") displayPoster(destination);
  else fold();
}

previous.addEventListener("click", () => navigate(-1));
next.addEventListener("click", () => navigate(1));
target.addEventListener("click", unfold);
previewButton.addEventListener("click", () => {
  const reverse = state === "flipped" || (state === "open" && Math.cos(yaw * Math.PI / 180) < 0);
  const number = sources[destination][reverse ? 1 : 0];
  const alt = `плакат ${destination + 1}, ${reverse ? "оборот" : "лицевая сторона"}`;
  imagePreview.open(posterSource(number), alt, previewButton);
});

stage.addEventListener("pointerdown", event => {
  if (state !== "open" || !event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
  suppressClick = false;
  stage.setPointerCapture(event.pointerId);
});

stage.addEventListener("pointermove", event => {
  if (!gesture || event.pointerId !== gesture.id) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!suppressClick && Math.hypot(dx, dy) < 6) return;
  suppressClick = true;
  yaw = gesture.yaw + dx * 360 / frame.offsetWidth;
  pitch = Math.max(-65, Math.min(65, gesture.pitch - dy * 130 / frame.offsetHeight));
  draw();
});

stage.addEventListener("lostpointercapture", event => {
  if (gesture?.id === event.pointerId) gesture = null;
});
document.addEventListener("pointerdown", () => { suppressClick = false; }, true);
document.addEventListener("click", event => {
  if (state !== "open" || event.target.closest("a, button")) return;
  if (suppressClick) return;
  if (stage.contains(event.target)) previewButton.click();
  else fold();
});

viewer.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Escape") {
    fold();
  } else if (event.target === stage && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    if (state === "open") fold();
    else unfold();
  } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    if (state === "open" && event.target === stage && event.shiftKey) {
      yaw += 30 * direction;
      draw();
    } else {
      (direction > 0 ? next : previous).click();
    }
  }
});

displayPoster(0);
new ResizeObserver(() => {
  if (!frame.offsetWidth) return;
  spreadScale = Math.min(1.7, stage.clientWidth * .95 / frame.offsetWidth);
  frame.style.setProperty("--spread-scale", spreadScale);
  draw();
}).observe(frame);
