function createBookStickers(book, leaf) {
  const toggle = book.querySelector(".book-stickers__toggle");
  const sheet = document.getElementById(toggle.getAttribute("aria-controls"));
  const description = book.closest(".project-layout").querySelector(".description");
  const media = book.closest(".project-media");
  const hasSideDescription = matchMedia("(width > 760px)");
  const stickers = new Map([...sheet.querySelectorAll(".book-sticker")].map(image => [
    image, { image, home: image.style.cssText, placement: null },
  ]));
  const pageSlots = new Map();
  const siteLayer = document.createElement("div");
  siteLayer.className = "book-stickers__site";
  siteLayer.hidden = true;
  const fixedLayer = siteLayer.cloneNode();
  fixedLayer.classList.add("book-stickers__site--fixed");
  document.body.append(siteLayer, fixedLayer);
  toggle.hidden = false;

  const root = document.documentElement;
  let visible = false;
  let drag = null;
  let scrollFrame;

  function positionSticker(image, x, y, width) {
    image.style.setProperty("--x", x);
    image.style.setProperty("--y", y);
    image.style.setProperty("--width", width);
  }

  function positionOnPage(image, { x, y, width }) {
    positionSticker(image, `${x * 100}%`, `${y * 100}%`, `${width * 100}%`);
  }

  function renderSticker(sticker) {
    const { image, home, placement } = sticker;
    if (drag?.sticker === sticker) return;
    image.classList.remove("book-sticker--dragging");

    if (!placement) {
      image.style.cssText = home;
      if (image.parentNode !== sheet) sheet.append(image);
    } else if (placement.page === null) {
      const { x, y, width, fixed } = placement;
      const layer = fixed ? fixedLayer : siteLayer;
      const left = fixed ? `${x}px` : `${x * 100}%`;
      positionSticker(image, left, `${y}px`, `${width}px`);
      if (image.parentNode !== layer) layer.append(image);
    } else {
      const slot = visible ? pageSlots.get(placement.page) : null;
      if (!slot) {
        image.remove();
        return;
      }
      positionOnPage(image, placement);
      if (image.parentNode !== slot) slot.append(image);
    }
  }

  function showPage(slot, page) {
    for (const [number, previousSlot] of pageSlots) {
      if (previousSlot === slot) pageSlots.delete(number);
    }
    if (page !== null) pageSlots.set(page, slot);
    stickers.forEach(renderSticker);
  }

  // Give each slice of a turning page the matching piece of its sticker layer.
  function prepareTurn(frontPage, backPage) {
    leaf.querySelectorAll(".book-stickers__turn").forEach(layer => layer.remove());
    for (const [page, selector] of [
      [frontPage, ".book-viewer__face:not(.book-viewer__face--back)"],
      [backPage, ".book-viewer__face--back"],
    ]) {
      if (page === null) continue;
      const layer = document.createElement("div");
      layer.className = "book-stickers__turn";
      for (const { image, placement } of stickers.values()) {
        if (placement?.page !== page || drag?.sticker.image === image) continue;
        const copy = image.cloneNode();
        positionOnPage(copy, placement);
        layer.append(copy);
      }
      if (layer.childElementCount) {
        leaf.querySelectorAll(selector).forEach(face => face.append(layer.cloneNode(true)));
      }
    }
  }

  function setVisible(open) {
    visible = open;
    sheet.hidden = siteLayer.hidden = fixedLayer.hidden = !open;
    book.classList.toggle("has-visible-stickers", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "спрятать наклейки" : "достать наклейки";
    stickers.forEach(renderSticker);
  }

  toggle.addEventListener("click", () => {
    if (drag) finishDrag(false);
    setVisible(!visible);
    if (visible) sheet.scrollIntoView({ block: "nearest" });
  });

  function clampCenter(value, size, extent) {
    return Math.max(size / 2, Math.min(value, extent - size / 2));
  }

  function placeSticker({ sticker, x, y, offsetX, offsetY, width, height }) {
    const target = document.elementFromPoint(x, y);
    if (target?.closest(".book-stickers__sheet") === sheet) {
      sticker.placement = null;
      return;
    }

    const centerX = x + offsetX;
    const centerY = y + offsetY;
    const slot = target?.closest(".book-viewer__slot");
    const page = [...pageSlots].find(([, pageSlot]) => pageSlot === slot)?.[0];
    if (page !== undefined) {
      const bounds = slot.getBoundingClientRect();
      const pageWidth = Number(sticker.image.dataset.pageWidth);
      const desiredWidth = pageWidth ? pageWidth * bounds.width : width;
      const fittedWidth = Math.min(desiredWidth, bounds.width, bounds.height * width / height);
      const fittedHeight = fittedWidth * height / width;
      sticker.placement = {
        page,
        x: clampCenter(centerX - bounds.left, fittedWidth, bounds.width) / bounds.width,
        y: clampCenter(centerY - bounds.top, fittedHeight, bounds.height) / bounds.height,
        width: fittedWidth / bounds.width,
      };
      return;
    }

    const viewportWidth = root.clientWidth;
    const fixed = description.contains(target)
      || (hasSideDescription.matches && x < media.getBoundingClientRect().left);
    const clampedX = clampCenter(centerX, width, viewportWidth);
    sticker.placement = {
      page: null,
      fixed,
      x: fixed ? clampedX : clampedX / viewportWidth,
      y: fixed
        ? clampCenter(centerY, height, root.clientHeight)
        : clampCenter(centerY + window.scrollY, height, root.scrollHeight),
      width,
    };
  }

  function scrollWhileDragging() {
    const edge = 64;
    const distance = Math.min(drag.y - edge, 0) + Math.max(drag.y - window.innerHeight + edge, 0);
    if (distance) window.scrollBy(0, Math.sign(distance) * Math.min(16, 1 + Math.abs(distance) / 4));
    scrollFrame = requestAnimationFrame(scrollWhileDragging);
  }

  document.addEventListener("pointerdown", event => {
    const sticker = stickers.get(event.target);
    if (!visible || !sticker || drag || !leaf.hidden || event.button !== 0 || !event.isPrimary) return;
    const { left, top, width, height } = sticker.image.getBoundingClientRect();
    const { clientX: x, clientY: y, pointerId } = event;
    if (!width || !height) return;
    event.preventDefault();
    event.stopPropagation();
    drag = {
      sticker, pointerId, x, y, width, height,
      offsetX: left + width / 2 - x,
      offsetY: top + height / 2 - y,
    };
    document.body.setPointerCapture(pointerId);
    root.classList.add("is-dragging-sticker");
    sticker.image.classList.add("book-sticker--dragging");
    positionSticker(sticker.image, `${left + width / 2}px`, `${top + height / 2}px`, `${width}px`);
    document.body.append(sticker.image);
    scrollFrame = requestAnimationFrame(scrollWhileDragging);
  }, true);

  document.addEventListener("pointermove", event => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    positionSticker(
      drag.sticker.image, `${drag.x + drag.offsetX}px`, `${drag.y + drag.offsetY}px`, `${drag.width}px`,
    );
  });

  function finishDrag(commit) {
    const active = drag;
    cancelAnimationFrame(scrollFrame);
    if (commit) placeSticker(active);
    drag = null;
    root.classList.remove("is-dragging-sticker");
    if (document.body.hasPointerCapture(active.pointerId)) {
      document.body.releasePointerCapture(active.pointerId);
    }
    // A reattached sticker goes on top of any already at the destination.
    active.sticker.image.remove();
    renderSticker(active.sticker);
  }

  document.addEventListener("pointerup", event => {
    if (drag?.pointerId !== event.pointerId) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    finishDrag(true);
  });

  for (const eventName of ["pointercancel", "lostpointercapture"]) {
    document.addEventListener(eventName, event => {
      if (drag?.pointerId === event.pointerId) finishDrag(false);
    });
  }

  return { showPage, prepareTurn };
}
