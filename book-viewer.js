const book = document.querySelector(".book-viewer");
const spread = book.querySelector(".book-viewer__pages");
const cover = spread.querySelector("img");
const totalPages = Number(book.dataset.pageCount);
const [grayscaleFrom, grayscaleTo] = (book.dataset.grayscalePages ?? "").split("-").map(Number);
const pageSrc = cover.getAttribute("src");
const pageSrcset = cover.getAttribute("srcset");
const tapOnly = book.hasAttribute("data-tap-only");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const pageCache = new Map();
const sliceCount = 28;
let firstPage = 1;
let activeTurn = null;
let gesture = null;
let overviewPages = null;

const volume = document.createElement("div");
volume.className = "book-viewer__volume";
const left = document.createElement("div");
left.className = "book-viewer__slot";
const right = document.createElement("div");
right.className = "book-viewer__slot book-viewer__slot--right";

const leaf = document.createElement("div");
leaf.className = "book-viewer__leaf";
leaf.setAttribute("aria-hidden", "true");
leaf.hidden = true;

const slices = Array.from({ length: sliceCount }, () => {
  const slice = document.createElement("div");
  slice.className = "book-viewer__slice";
  slice.innerHTML = '<div class="book-viewer__face"></div><div class="book-viewer__face book-viewer__face--back"></div>';
  leaf.append(slice);
  return slice;
});

volume.append(left, right, leaf);
spread.append(volume);
const stickers = window.createBookStickers?.(book, leaf);

const controls = document.createElement("figcaption");
controls.className = "book-viewer__controls";
controls.innerHTML = `
  <button type="button" aria-label="предыдущий разворот">←</button>
  <output aria-live="polite" aria-atomic="true"></output>
  <button type="button" aria-label="следующий разворот">→</button>
  <div class="book-viewer__previews">
    <button type="button" aria-haspopup="dialog">увеличить левую</button>
    <button type="button" aria-haspopup="dialog">увеличить правую</button>
  </div>
`;
book.append(controls);
book.tabIndex = 0;

const [previous, next, previewLeft, previewRight] = controls.querySelectorAll("button");
const position = controls.querySelector("output");

function pagesAt(start) {
  if (start === 1) return [null, 1];
  return [start, start + 1 <= totalPages ? start + 1 : null];
}

function targetIn(direction) {
  const step = firstPage === 1 || (firstPage === 2 && direction === -1) ? 1 : 2;
  const target = firstPage + direction * step;
  return target >= 1 && target <= totalPages ? target : null;
}

function pageAsset(number) {
  if (number === null) return null;
  if (pageCache.has(number)) return pageCache.get(number);

  const image = number === 1 ? cover : new Image();
  image.className = "book-viewer__page";
  if (number >= grayscaleFrom && number <= grayscaleTo) image.style.filter = "grayscale(1)";
  image.alt = number === 1 ? "обложка" : `страница ${number}`;
  image.draggable = false;
  image.decoding = "async";
  const fileNumber = String(number).padStart(3, "0");
  if (spread.clientWidth) image.sizes = `${Math.ceil(spread.clientWidth / 2)}px`;
  if (pageSrcset) image.srcset = pageSrcset.replaceAll("/001", `/${fileNumber}`);
  image.src = pageSrc.replace("/001", `/${fileNumber}`);
  image.loading = "eager";

  const ready = image.decode().then(() => image.classList.add("is-loaded")).catch(() => {});
  const asset = { image, ready };
  pageCache.set(number, asset);
  return asset;
}

function showPage(slot, number) {
  const page = pageAsset(number);
  if (!page) slot.replaceChildren();
  else if (slot.firstChild !== page.image) slot.replaceChildren(page.image);
  stickers?.showPage(slot, number);
}

function centerOffset(start) {
  const [leftPage, rightPage] = pagesAt(start);
  if (leftPage === null) return -25;
  return rightPage === null ? 25 : 0;
}

function renderSpread() {
  const [leftPage, rightPage] = pagesAt(firstPage);
  showPage(left, leftPage);
  showPage(right, rightPage);
  volume.style.translate = `${centerOffset(firstPage)}% 0`;
  const last = rightPage ?? leftPage;
  const range = leftPage !== null && rightPage !== null ? `${leftPage}–${rightPage}` : last;
  position.textContent = `${range} / ${totalPages}`;

  const back = targetIn(-1);
  const ahead = targetIn(1);
  previous.setAttribute("aria-disabled", back === null);
  next.setAttribute("aria-disabled", ahead === null);
  previewLeft.hidden = leftPage === null;
  previewRight.hidden = rightPage === null;
  previewLeft.textContent = rightPage === null ? "увеличить" : "увеличить левую";
  previewRight.textContent = leftPage === null ? "увеличить" : "увеличить правую";
  left.classList.toggle("is-turnable", back !== null && leftPage !== null);
  right.classList.toggle("is-turnable", ahead !== null && rightPage !== null);

  // Keep the following spreads decoded while the current leaf is turning.
  const nearby = [leftPage, rightPage];
  const upcoming = overviewPages?.slice(0, 3) ?? [];
  for (const target of [back, ahead, ...upcoming]) {
    if (target !== null) nearby.push(...pagesAt(target));
  }
  for (const number of pageCache.keys()) {
    if (!nearby.includes(number)) pageCache.delete(number);
  }
  nearby.forEach(pageAsset);
}

function paintTurn(turn) {
  const { direction, progress, target } = turn;
  const width = spread.clientWidth / 2;
  const offset = centerOffset(firstPage);
  volume.style.translate = `${offset + (centerOffset(target) - offset) * progress}% 0`;
  leaf.style.setProperty("--leaf-width", `${width}px`);
  if (progress === 0 || progress === 1) {
    leaf.hidden = true;
    return;
  }
  leaf.hidden = false;

  // Lay narrow strips along an arc. Each strip has the scan from both sides of the leaf.
  const curl = 1.9 * Math.sin(Math.PI * progress);
  const rootAngle = Math.PI * progress - curl / 2;
  const stripWidth = width / sliceCount;
  slices.forEach((slice, index) => {
    const distance = (index + 0.5) / sliceCount;
    const angle = rootAngle + curl * distance;
    const x = width * (Math.sin(angle) - Math.sin(rootAngle)) / curl;
    const z = width * (Math.cos(rootAngle) - Math.cos(angle)) / curl;
    slice.style.transform = `translate3d(${direction * x}px, 0, ${z}px) rotateY(${-direction * angle}rad) translateX(-50%)`;
    slice.style.setProperty("--face-shade", 0.22 * Math.abs(Math.sin(angle)));
    slice.style.width = `${stripWidth + 0.45}px`;
  });
}

function beginTurn(direction, target = targetIn(direction)) {
  if (activeTurn || target === null) return null;

  const turn = { direction, target, progress: 0, prepared: false };
  activeTurn = turn;
  if (reducedMotion.matches) {
    turn.ready = Promise.resolve();
    return turn;
  }

  const [oldLeft, oldRight] = pagesAt(firstPage);
  const [newLeft, newRight] = pagesAt(target);
  const forwards = direction === 1;
  const frontNumber = forwards ? oldRight : oldLeft;
  const backNumber = forwards ? newLeft : newRight;
  const front = pageAsset(frontNumber);
  const back = pageAsset(backNumber);
  const underneath = pageAsset(forwards ? newRight : newLeft);
  turn.ready = Promise.all([front?.ready, back?.ready, underneath?.ready]).then(() => {
    if (activeTurn !== turn) return;

    for (const [asset, property] of [[front, "--leaf-front"], [back, "--leaf-back"]]) {
      const url = asset?.image.currentSrc;
      leaf.style.setProperty(property, url ? `url("${url}")` : "none");
      leaf.style.setProperty(`${property}-filter`, asset?.image.style.filter || "none");
    }

    slices.forEach((slice, index) => {
      const position = index * 100 / (sliceCount - 1);
      slice.style.setProperty("--front-position", `${forwards ? position : 100 - position}%`);
      slice.style.setProperty("--back-position", `${forwards ? 100 - position : position}%`);
    });
    turn.prepared = true;
    stickers?.prepareTurn(frontNumber, backNumber);
    showPage(forwards ? right : left, forwards ? newRight : newLeft);
    paintTurn(turn);
  });
  return turn;
}

function completeTurn(turn, commit) {
  if (commit) firstPage = turn.target;
  activeTurn = null;
  leaf.hidden = true;
  renderSpread();
}

async function settleTurn(turn, commit) {
  if (!commit && !turn.prepared) {
    completeTurn(turn, false);
    return;
  }

  // Keep the starting page visible while textures for a fast click finish decoding.
  if (!turn.progress) turn.progress = 0.001;
  await turn.ready;
  if (!turn.prepared || reducedMotion.matches) {
    completeTurn(turn, commit);
    return;
  }

  const start = turn.progress;
  const end = commit ? 1 : 0;
  const automatic = overviewPages !== null;
  const duration = automatic ? 120 : Math.max(170, 660 * Math.abs(end - start));
  const started = performance.now();

  await new Promise(resolve => {
    function frame(now) {
      const time = Math.min(1, (now - started) / duration);
      const easing = automatic ? time : time * time * (3 - 2 * time);
      turn.progress = start + (end - start) * easing;
      if (time === 1) {
        completeTurn(turn, commit);
        resolve();
        return;
      }
      paintTurn(turn);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

function turnPage(direction) {
  if (overviewPages) return;
  const turn = beginTurn(direction);
  if (turn) settleTurn(turn, true);
}

async function playOverviewSpreads(lastPage) {
  while (firstPage !== lastPage) {
    const target = overviewPages.shift();
    await Promise.all(pagesAt(target).map(number => pageAsset(number)?.ready));
    const turn = beginTurn(Math.sign(target - firstPage), target);
    await settleTurn(turn, true);
    if (reducedMotion.matches) await new Promise(resolve => setTimeout(resolve, 170));
  }
}

async function flipOverviewBook(flipped) {
  spread.classList.toggle("is-flipped", flipped);
  if (reducedMotion.matches) return;

  const from = flipped ? 0 : 180;
  const frame = spread.parentElement;
  frame.classList.add("is-rotating");
  try {
    await spread.animate(
      { rotate: [`${from}deg`, `${from + 180}deg`] },
      { duration: 480, easing: "ease-in-out" },
    ).finished;
  } finally {
    frame.classList.remove("is-rotating");
  }
}

async function runOverview(button) {
  if (overviewPages || activeTurn || gesture) return;

  const forwards = [];
  const skipped = [];
  for (let start = 2; start < totalPages; start += 2) {
    if (start % 4 === 0 || start + 2 >= totalPages) forwards.push(start);
    else skipped.push(start);
  }

  overviewPages = [...forwards, totalPages, forwards.at(-1), ...skipped.reverse(), 1];
  button.setAttribute("aria-disabled", "true");
  controls.inert = true;
  position.setAttribute("aria-live", "off");
  if (spread.getBoundingClientRect().bottom > window.innerHeight) {
    spread.scrollIntoView({ block: "center", behavior: reducedMotion.matches ? "auto" : "smooth" });
  }
  try {
    await pageAsset(1).ready;
    firstPage = 1;
    renderSpread();
    await playOverviewSpreads(totalPages);
    await flipOverviewBook(true);
    await playOverviewSpreads(1);
    await flipOverviewBook(false);
  } finally {
    spread.classList.remove("is-flipped");
    controls.inert = false;
    position.setAttribute("aria-live", "polite");
    button.removeAttribute("aria-disabled");
    overviewPages = null;
  }
}

const overviewButton = book.querySelector(".book-viewer__overview");
if (overviewButton) {
  overviewButton.addEventListener("click", () => runOverview(overviewButton));
  overviewButton.hidden = false;
}

previous.addEventListener("click", () => turnPage(-1));
next.addEventListener("click", () => turnPage(1));

function previewPage(slot, button) {
  const page = slot.firstChild;
  if (!overviewPages && !activeTurn && page) imagePreview.open(page.src, page.alt, button, page.style.filter);
}

previewLeft.addEventListener("click", () => previewPage(left, previewLeft));
previewRight.addEventListener("click", () => previewPage(right, previewRight));

book.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

  event.preventDefault();
  turnPage(event.key === "ArrowLeft" ? -1 : 1);
});

spread.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0 || overviewPages || activeTurn || gesture) return;
  const slot = event.target.closest(".book-viewer__slot");
  if (!slot?.firstChild) return;

  gesture = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    side: slot === right ? 1 : -1,
    moved: false,
    turn: null,
  };
  spread.setPointerCapture(event.pointerId);
});

spread.addEventListener("pointermove", event => {
  if (gesture?.id !== event.pointerId) return;

  const horizontal = gesture.x - event.clientX;
  const vertical = event.clientY - gesture.y;
  if (Math.hypot(horizontal, vertical) > 8) gesture.moved = true;
  if (!tapOnly && !gesture.turn && Math.abs(horizontal) > Math.max(8, Math.abs(vertical))) {
    const direction = Math.sign(horizontal);
    if (event.pointerType === "touch" || direction === gesture.side) {
      gesture.turn = beginTurn(direction);
    }
  }

  const turn = gesture.turn;
  if (!turn) return;
  const distance = Math.min(1.98, Math.max(0.002, horizontal * turn.direction / (spread.clientWidth / 2)));
  turn.progress = Math.acos(1 - distance) / Math.PI;
  if (turn.prepared) paintTurn(turn);
});

function releasePointer(event) {
  if (gesture?.id !== event.pointerId) return;
  const { x, side, moved, turn } = gesture;
  gesture = null;

  if (turn) {
    const distance = (x - event.clientX) * turn.direction;
    settleTurn(turn, event.type === "pointerup" && distance > Math.min(75, spread.clientWidth * 0.13));
  } else if (event.type === "pointerup" && !moved) {
    turnPage(side);
  }
}

spread.addEventListener("pointerup", releasePointer);
spread.addEventListener("pointercancel", releasePointer);
spread.addEventListener("lostpointercapture", releasePointer);
spread.addEventListener("dragstart", event => event.preventDefault());

if (!tapOnly) {
  let wheelDistance = 0;
  let wheelUsed = false;
  let wheelReset;
  spread.addEventListener("wheel", event => {
    if (event.ctrlKey || overviewPages) return;
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (!horizontal && document.activeElement !== book) return;

    const delta = horizontal ? event.deltaX : event.deltaY;
    if (!delta || targetIn(Math.sign(delta)) === null) return;
    event.preventDefault();
    clearTimeout(wheelReset);
    wheelReset = setTimeout(() => {
      wheelDistance = 0;
      wheelUsed = false;
    }, 180);

    if (wheelUsed || activeTurn || gesture) return;
    wheelDistance += delta * (event.deltaMode === 1 ? 16 : 1);
    if (Math.abs(wheelDistance) >= 24 || event.deltaMode === 2) {
      wheelUsed = true;
      turnPage(Math.sign(wheelDistance));
    }
  }, { passive: false });
}

new ResizeObserver(() => {
  const size = `${Math.max(1, Math.ceil(spread.clientWidth / 2))}px`;
  for (const { image } of pageCache.values()) image.sizes = size;
  if (activeTurn?.prepared) paintTurn(activeTurn);
}).observe(spread);

renderSpread();
