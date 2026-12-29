const viewer = document.querySelector(".poster-viewer");
const stage = viewer.querySelector(".poster-stage");
const frame = viewer.querySelector(".poster-frame");
const stack = viewer.querySelector(".poster-stack");
const sheet = viewer.querySelector(".poster-sheet");
const rotor = viewer.querySelector(".poster-rotor");
const target = viewer.querySelector(".poster-target");
const ending = viewer.querySelector(".poster-ending");
const onboarding = viewer.querySelector(".poster-onboarding");
const hint = onboarding.querySelector("#poster-hint");
const position = viewer.querySelector("output");
const [previous, next] = viewer.querySelectorAll(".book-viewer__controls button");
const previewButton = viewer.querySelector(".poster-preview");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");

const sources = [[1, 2], [3, 4], [5, 6], [7, 8]];
const posterActions = {
  closed: "перевернуть плакат",
  flipped: "раскрыть на треть",
  spread: "раскрыть полностью",
  open: "повернуть на 360°",
  turned: "сложить плакат и перейти к следующему",
};

function posterSource(number, detail = false) {
  const directory = detail ? "web/detail" : "web";
  const path = `../строчков/${directory}/${String(number).padStart(3, "0")}.webp`;
  return new URL(path, document.baseURI).href;
}

// 0 = folded, 1 = flipped, 2 = top third, 3 = whole sheet.
let progress = 0;
let destination = 0;
let animationFrame = 0;
let closing = false;
let yaw = 0;
let pitch = 0;
let stackProgress = 0;
let spreadScale = 1;
let state = "closed";
let gesture = null;
let suppressClick = false;

function isUnfolded() {
  return state === "open" || state === "turned";
}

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
  sheet.style.transform = `translateX(${-stackProgress * 72}%) scale(${scale}) translate(${-centerX}%, ${-centerY}%)`;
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

function positionOnboarding() {
  if (onboarding.hidden) return;
  const bounds = viewer.getBoundingClientRect();
  const button = target.getBoundingClientRect();
  // Keep the hint outside the area where the unfolded sheet can rotate.
  const top = isUnfolded() ? stage.getBoundingClientRect().top : button.top;
  onboarding.style.setProperty("--hint-x", `${button.left + button.width * .68 - bounds.left}px`);
  onboarding.style.setProperty("--hint-y", `${top - bounds.top}px`);
}

function setState(value) {
  state = value;
  stage.dataset.state = value;
  const atEnd = state === "end";
  frame.hidden = atEnd;
  ending.hidden = !atEnd;
  previewButton.hidden = atEnd;
  previewButton.disabled = state === "moving";
  const action = posterActions[state];
  target.hidden = !action;
  if (action) target.setAttribute("aria-label", action);
  const showOnboarding = destination === 0 && Boolean(action);
  onboarding.hidden = !showOnboarding;
  if (showOnboarding) {
    hint.textContent = state === "open" ? "нажать или потянуть" : "нажать";
    stage.setAttribute("aria-describedby", hint.id);
    positionOnboarding();
  } else {
    stage.removeAttribute("aria-describedby");
  }
}

function displayPoster(index) {
  destination = index;
  viewer.toggleAttribute("data-onboarding", index === 0);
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

function moveTo(step, finish, stepDuration = 560) {
  const start = progress;
  setState("moving");
  animate(Math.abs(step - start) * stepDuration, t => {
    progress = start + (step - start) * t;
  }, finish);
}

function activatePoster() {
  if (target.hidden) return;
  stage.focus({ preventScroll: true });
  if (state === "open") {
    const startYaw = yaw;
    setState("moving");
    animate(1080, t => { yaw = startYaw + 360 * t; }, () => {
      yaw = startYaw;
      setState("turned");
    });
  } else if (state === "turned") {
    navigate(1, true);
  } else {
    const step = progress + 1;
    moveTo(step, () => setState(["closed", "flipped", "spread", "open"][step]));
  }
}

function fold(putInStack = false) {
  if (closing || state === "end") return;
  closing = true;
  gesture = null;
  setState("moving");

  const nextPoster = putInStack && !reduceMotion.matches ? sources[destination] : null;
  let cover;
  let coverReady;
  if (nextPoster) {
    cover = new Image();
    cover.src = posterSource(nextPoster[0]);
    coverReady = cover.decode().then(() => true, () => false);
  }

  function showDestination() {
    stack.hidden = true;
    stack.classList.remove("is-on-top");
    stackProgress = 0;
    closing = false;
    displayPoster(destination);
  }

  function moveStack(amount) {
    stackProgress = amount;
    stack.style.setProperty("--stack-offset", `${amount * 14}%`);
  }

  async function slideUnderNext() {
    if (!coverReady || !await coverReady || sources[destination] !== nextPoster) {
      showDestination();
      return;
    }
    stack.style.setProperty("--front", `url("${cover.src}")`);
    stack.hidden = false;
    animate(320, moveStack, () => {
      // The folded covers clear each other before the next sheet comes to the top.
      stack.classList.add("is-on-top");
      animate(380, t => moveStack(1 - t), showDestination);
    });
  }

  function closeSheet() {
    moveTo(0, () => {
      if (putInStack) {
        slideUnderNext();
      } else {
        // Paint the folded sheet before exchanging its artwork.
        requestAnimationFrame(showDestination);
      }
    }, putInStack ? 320 : 560);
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

function navigate(direction, putInStack = false) {
  destination = Math.max(0, Math.min(sources.length, destination + direction));
  previous.disabled = destination === 0;
  next.disabled = destination === sources.length;
  if (state === "closed" || state === "end") displayPoster(destination);
  else fold(putInStack);
}

previous.addEventListener("click", () => navigate(-1));
next.addEventListener("click", () => navigate(1));
target.addEventListener("click", event => {
  if (!suppressClick || event.detail === 0) activatePoster();
});
previewButton.addEventListener("click", () => {
  const reverse = state === "flipped" || (isUnfolded() && Math.cos(yaw * Math.PI / 180) < 0);
  const number = sources[destination][reverse ? 1 : 0];
  const alt = `плакат ${destination + 1}, ${reverse ? "оборот" : "лицевая сторона"}`;
  imagePreview.open(posterSource(number, true), alt, previewButton);
});

target.addEventListener("pointerdown", event => {
  if (!isUnfolded() || !event.isPrimary || event.button !== 0) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw, pitch };
  target.setPointerCapture(event.pointerId);
});

target.addEventListener("pointermove", event => {
  if (!gesture || event.pointerId !== gesture.id) return;
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (!suppressClick && Math.hypot(dx, dy) < 6) return;
  suppressClick = true;
  yaw = gesture.yaw + dx * 360 / frame.offsetWidth;
  pitch = Math.max(-65, Math.min(65, gesture.pitch - dy * 130 / frame.offsetHeight));
  draw();
});

target.addEventListener("lostpointercapture", event => {
  if (gesture?.id === event.pointerId) gesture = null;
});
document.addEventListener("pointerdown", () => { suppressClick = false; }, true);
document.addEventListener("click", event => {
  if (isUnfolded() && !suppressClick && !event.target.closest("a, button, .poster-stage")) fold();
});

viewer.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Escape") {
    fold();
  } else if (event.target === stage && (event.key === "Enter" || event.key === " ")) {
    event.preventDefault();
    if (!event.repeat) activatePoster();
  } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    if (isUnfolded() && event.target === stage && event.shiftKey) {
      yaw += 30 * direction;
      draw();
    } else {
      (direction > 0 ? next : previous).click();
    }
  }
});

displayPoster(0);
const resizeObserver = new ResizeObserver(() => {
  if (!frame.offsetWidth) return;
  spreadScale = Math.min(1.7, stage.clientWidth * .95 / frame.offsetWidth);
  frame.style.setProperty("--spread-scale", spreadScale);
  draw();
  positionOnboarding();
});
resizeObserver.observe(frame);
resizeObserver.observe(stage);
