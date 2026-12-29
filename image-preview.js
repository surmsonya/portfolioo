const imagePreview = (() => {
  const dialog = document.createElement("dialog");
  dialog.className = "image-preview";
  dialog.setAttribute("aria-label", "увеличенное изображение");

  const preview = document.createElement("img");
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "закрыть просмотр");
  close.autofocus = true;
  dialog.append(preview, close);
  document.body.append(dialog);

  const maxScale = 6;
  const pointers = new Map();
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let startPoint;
  let dragged = false;
  let gestureScale = 1;

  function draw() {
    const fit = preview.naturalWidth
      ? Math.min(preview.clientWidth / preview.naturalWidth, preview.clientHeight / preview.naturalHeight)
      : 0;
    const limitX = Math.max(0, (preview.naturalWidth * fit * scale - dialog.clientWidth) / 2);
    const limitY = Math.max(0, (preview.naturalHeight * fit * scale - dialog.clientHeight) / 2);
    offsetX = Math.max(-limitX, Math.min(limitX, offsetX));
    offsetY = Math.max(-limitY, Math.min(limitY, offsetY));
    preview.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
    dialog.classList.toggle("is-zoomed", scale > 1);
  }

  function zoomTo(requestedScale, x, y, dx = 0, dy = 0) {
    const nextScale = Math.max(1, Math.min(maxScale, requestedScale));
    const change = nextScale / scale - 1;
    offsetX += dx + change * (offsetX - x + dialog.clientWidth / 2);
    offsetY += dy + change * (offsetY - y + dialog.clientHeight / 2);
    scale = nextScale;
    draw();
  }

  function resetZoom() {
    pointers.clear();
    dragged = false;
    scale = gestureScale = 1;
    offsetX = offsetY = 0;
    draw();
  }

  close.addEventListener("click", event => {
    if (!dragged || event.detail === 0) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    preview.removeAttribute("src");
  });

  close.addEventListener("pointerdown", event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!pointers.size) {
      dragged = false;
      startPoint = point;
    } else {
      dragged = true;
    }
    pointers.set(event.pointerId, point);
    close.setPointerCapture(event.pointerId);
  });

  close.addEventListener("pointermove", event => {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const point = { x: event.clientX, y: event.clientY };
    const dx = point.x - before.x;
    const dy = point.y - before.y;
    pointers.set(event.pointerId, point);

    if (pointers.size === 2) {
      const [[firstId, first], [, second]] = pointers;
      const other = firstId === event.pointerId ? second : first;
      const distance = Math.hypot(before.x - other.x, before.y - other.y);
      if (!distance) return;
      const nextDistance = Math.hypot(point.x - other.x, point.y - other.y);
      zoomTo(scale * nextDistance / distance, (before.x + other.x) / 2, (before.y + other.y) / 2, dx / 2, dy / 2);
      return;
    }

    if (!dragged && Math.hypot(point.x - startPoint.x, point.y - startPoint.y) < 5) return;
    dragged = true;
    offsetX += dx;
    offsetY += dy;
    draw();
  });

  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    close.addEventListener(type, event => pointers.delete(event.pointerId));
  }

  dialog.addEventListener("wheel", event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? dialog.clientHeight : 1;
    const sensitivity = event.ctrlKey ? 0.01 : 0.002;
    zoomTo(scale * Math.exp(-event.deltaY * unit * sensitivity), event.clientX, event.clientY);
  }, { passive: false });

  // Safari sends native gesture events for trackpad pinches.
  dialog.addEventListener("gesturestart", event => {
    event.preventDefault();
    gestureScale = scale;
  }, { passive: false });
  dialog.addEventListener("gesturechange", event => {
    event.preventDefault();
    if (pointers.size >= 2) return;
    const x = event.clientX ?? dialog.clientWidth / 2;
    const y = event.clientY ?? dialog.clientHeight / 2;
    zoomTo(gestureScale * event.scale, x, y);
  }, { passive: false });

  dialog.addEventListener("keydown", event => {
    const factors = { "+": 1.25, "=": 1.25, "-": 0.8, "0": 0 };
    if (!Object.hasOwn(factors, event.key)) return;
    event.preventDefault();
    zoomTo(scale * factors[event.key], dialog.clientWidth / 2, dialog.clientHeight / 2);
  });

  new ResizeObserver(() => {
    if (dialog.open) draw();
  }).observe(dialog);

  function open(src, alt, trigger, filter = "") {
    if (dialog.open) return;
    preview.alt = alt;
    preview.style.filter = filter;
    preview.src = src;
    trigger.focus({ preventScroll: true });
    dialog.showModal();
    resetZoom();
  }

  for (const image of document.querySelectorAll(".project-media__cover, .project-gallery img")) {
    function markLoaded() {
      image.decode().then(() => image.classList.add("is-loaded")).catch(() => {});
    }

    image.addEventListener("load", markLoaded);
    if (image.complete && image.naturalWidth) markLoaded();

    const button = document.createElement("button");
    button.type = "button";
    button.className = "image-preview-trigger";
    button.setAttribute("aria-haspopup", "dialog");
    const picture = image.closest("picture");
    const media = picture ?? image;
    media.before(button);
    button.append(media);
    button.addEventListener("click", () => open(picture ? image.currentSrc : image.src, image.alt, button));
  }

  return { open };
})();
