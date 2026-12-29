(() => {
  const trigger = document.querySelector(".home-collage-trigger");
  const layout = document.querySelector(".home-layout");
  const canvas = document.querySelector(".home-collage");
  const context = canvas.getContext("2d");
  if (!context) return;

  const contact = document.querySelector("[data-collage-contact]");
  const contacts = document.querySelector(".home-contacts");
  const intro = document.querySelector(".home-intro");
  const instagramNote = document.querySelector(".home-instagram-note");
  const projects = [...document.querySelectorAll(".project-list a")];
  const arrows = [...document.querySelectorAll(".home-collage-arrow")];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const runLength = 1350;
  const ambientHold = 420;
  // Half the start-to-start intervals of the large patterns in coral-pattern.js.
  const ambientIntervals = [5640, 4860];
  const mediaGroups = Object.values(homeCollageMedia);
  const ambientMedia = mediaGroups.flat();
  let loading;
  let playback;
  let ambientTimer;
  let ambientCycle = 0;
  let lastAmbientSources = [];
  let detailsTimeout;

  function loadImages() {
    if (!loading) {
      const image = new Image();
      image.fetchPriority = "low";
      loading = new Promise((resolve, reject) => {
        image.onload = () => resolve(image);
        image.onerror = reject;
      }).catch(() => {
        loading = null;
        return null;
      });
      image.src = "assets/home-collage.webp";
    }
    return loading;
  }

  function padded({ left, right, top, bottom }, gap) {
    return {
      left: Math.floor(left - gap),
      right: Math.ceil(right + gap),
      top: Math.floor(top - gap),
      bottom: Math.ceil(bottom + gap)
    };
  }

  function textBounds() {
    const contactBox = padded(contact.getBoundingClientRect(), 6);
    const introBox = padded(intro.getBoundingClientRect(), 8);
    const projectLines = projects.flatMap(link => [...link.getClientRects()].map(rect => padded(rect, 5)));
    const arrowBoxes = arrows.map(arrow => padded(arrow.getBoundingClientRect(), 2));
    const obstacles = [padded(contacts.getBoundingClientRect(), 6), introBox, ...projectLines, ...arrowBoxes];
    if (getComputedStyle(instagramNote).visibility === "visible") {
      obstacles.push(padded(instagramNote.getBoundingClientRect(), 6));
    }
    return {
      obstacles,
      frames: [[contactBox], projectLines],
      introBox
    };
  }

  function overlaps([x, y, w, h], { left, right, top, bottom }) {
    return x < right && x + w > left && y < bottom && y + h > top;
  }

  function openAreas(width, height, obstacles) {
    // At every pair of text edges, keep the uninterrupted horizontal gaps.
    const limits = obstacles.flatMap(({ top, bottom }) => [top, bottom]);
    const rows = [...new Set([0, ...limits.filter(y => y > 0 && y < height), height])].sort((a, b) => a - b);
    const ordered = [...obstacles].sort((a, b) => a.left - b.left);
    const areas = [];
    for (const [index, top] of rows.entries()) {
      for (const bottom of rows.slice(index + 1)) {
        let left = 0;
        for (const box of ordered) {
          if (box.top >= bottom || box.bottom <= top) continue;
          const right = Math.min(width, box.left);
          if (right > left) areas.push({ left, right, top, bottom });
          left = Math.max(left, box.right);
        }
        if (width > left) areas.push({ left, right: width, top, bottom });
      }
    }
    return areas;
  }

  function shuffled(items) {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [result[index], result[other]] = [result[other], result[index]];
    }
    return result;
  }

  function imageOrder() {
    return mediaGroups
      .flatMap(group => shuffled(group).map((source, index) => ({
        source,
        order: (index + Math.random()) / group.length
      })))
      .sort((a, b) => a.order - b.order)
      .map(item => item.source);
  }

  function positions(width, height, frames, introBox) {
    const columns = width < 600 ? 4 : 5;
    const rows = width < 600 ? 5 : 4;
    const field = Array.from({ length: columns * rows }, (_, index) => ({
      x: (index % columns + 0.5) * width / columns,
      y: (Math.floor(index / columns) + 0.5) * height / rows,
      size: Math.min(width / columns, height / rows)
    }));
    field.push({ x: width * 0.41, y: height * 0.48, size: Math.min(width, height) * 0.24 });

    const edges = [
      [0.2, 0, 0, -1], [0.76, 0, 0, -1],
      [0.23, 1, 0, 1], [0.79, 1, 0, 1],
      [0, 0.38, -1, 0], [1, 0.38, 1, 0]
    ];
    const rims = frames.flatMap((lines, index) => {
      const top = Math.min(...lines.map(line => line.top));
      const bottom = Math.max(...lines.map(line => line.bottom));
      const left = Math.min(...lines.map(line => line.left));
      const right = Math.max(...lines.map(line => line.right));
      return edges.map(([x, y, sideX, sideY]) => {
        const anchorY = top + (bottom - top) * y;
        const rightOfLine = lines.find(line => anchorY >= line.top && anchorY <= line.bottom)?.right;
        return {
          x: sideX === 1 ? rightOfLine ?? right : left + (right - left) * x,
          y: anchorY,
          sideX,
          sideY,
          size: Math.max(50, Math.min(index === 0 ? 135 : 174, width * 0.21, height * 0.21))
        };
      });
    });
    if (width < 600) {
      const { left, right, top, bottom } = introBox;
      const introHeight = bottom - top;
      const sides = [
        { x: left, y: top + introHeight * 0.32, sideX: -1, size: left * 0.83 },
        { x: right, y: top + introHeight * 0.68, sideX: 1, size: (width - right) * 0.83 }
      ];
      rims.push(...sides.filter(position => position.size > 18));
    }
    return shuffled([...field, ...rims]);
  }

  function tile(source, position, width, areas) {
    const [, , sourceWidth, sourceHeight] = source;
    const { x, y, size, sideX = 0, sideY = 0 } = position;
    const onEdge = Boolean(sideX || sideY);
    const fieldScale = width < 600 ? 1.18 : 1;
    const scale = size * (onEdge ? 0.76 + Math.random() * 0.53 : fieldScale + Math.random() * 1.05);
    const largestRatio = scale / Math.max(sourceWidth, sourceHeight);
    const jitter = onEdge ? 56 : size * 0.85;
    const targetX = x + (Math.random() - 0.5) * jitter;
    const targetY = y + (Math.random() - 0.5) * jitter;
    const gap = Math.random() * 13;
    let best;
    let bestScore = Infinity;

    for (const area of areas) {
      const left = sideX === 1 ? Math.max(area.left, x) : area.left;
      const right = sideX === -1 ? Math.min(area.right, x) : area.right;
      const top = sideY === 1 ? Math.max(area.top, y) : area.top;
      const bottom = sideY === -1 ? Math.min(area.bottom, y) : area.bottom;
      const fit = Math.min(largestRatio, (right - left) / sourceWidth, (bottom - top) / sourceHeight);
      if (fit <= 0) continue;
      const w = Math.floor(sourceWidth * fit);
      const h = Math.floor(sourceHeight * fit);
      if (!w || !h) continue;

      const idealX = sideX ? x + sideX * (w / 2 + gap) : targetX;
      const idealY = sideY ? y + sideY * (h / 2 + gap) : targetY;
      const px = Math.max(Math.ceil(left), Math.min(Math.round(idealX - w / 2), Math.floor(right - w)));
      const py = Math.max(Math.ceil(top), Math.min(Math.round(idealY - h / 2), Math.floor(bottom - h)));
      const distance = Math.hypot(px + w / 2 - idealX, py + h / 2 - idealY);
      const score = distance + (1 - fit / largestRatio) * scale * 0.8;
      if (score < bestScore) {
        best = [px, py, w, h];
        bestScore = score;
      }
    }
    if (!best && onEdge) return tile(source, { x, y, size }, width, areas);
    return best;
  }

  function timeline(width, height, { frames, obstacles, introBox }) {
    const slots = positions(width, height, frames, introBox);
    const areas = openAreas(width, height, obstacles);
    if (!areas.length) return [];
    const sources = imageOrder();
    const staticFrame = reducedMotion.matches;
    const lastStart = runLength - 230;
    return (staticFrame ? sources.slice(0, slots.length) : sources).map((source, index) => {
      const progress = index / Math.max(1, sources.length - 1);
      const start = staticFrame ? 0 : lastStart * progress ** 1.3;
      const position = slots[index % slots.length];
      const onEdge = Boolean(position.sideX || position.sideY);
      const shortest = onEdge ? 170 : 95;
      const longest = Math.min(runLength - start, onEdge ? 490 : 450);
      const end = staticFrame ? runLength : start + shortest + Math.sqrt(Math.random()) * (longest - shortest);
      return { source, box: tile(source, position, width, areas), start, end };
    });
  }

  function previewCards(sources, width, height, { frames, obstacles, introBox }) {
    const slots = positions(width, height, frames, introBox);
    const occupied = [...obstacles];
    return sources.map((source, index) => {
      const box = tile(source, slots[index], width, openAreas(width, height, occupied));
      if (box) {
        const [left, top, w, h] = box;
        occupied.push(padded({ left, right: left + w, top, bottom: top + h }, 6));
      }
      return { source, box };
    });
  }

  function paint(image, cards, { obstacles }) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelRatio = Math.min(devicePixelRatio, 2);
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    for (const { source, box } of cards) {
      if (box && !obstacles.some(area => overlaps(box, area))) context.drawImage(image, ...source, ...box);
    }
  }

  function stopPlayback() {
    cancelAnimationFrame(playback?.frame);
    clearTimeout(playback?.timer);
    playback = null;
    canvas.hidden = true;
  }

  async function play(kind, sources) {
    if (kind === "intro" && playback?.kind === kind) return;
    stopPlayback();
    const current = { kind, sources };
    playback = current;
    const image = await loadImages();
    if (playback !== current) return;
    if (!image) {
      stopPlayback();
      return;
    }

    canvas.hidden = false;
    if (kind !== "intro") {
      const selection = kind === "project" ? shuffled(sources).slice(0, 3) : sources;
      let cards;
      current.redraw = (reposition = false) => {
        const bounds = textBounds();
        if (reposition) cards = previewCards(selection, canvas.clientWidth, canvas.clientHeight, bounds);
        paint(image, cards, bounds);
      };
      current.redraw(true);
      if (kind === "ambient") current.timer = setTimeout(stopPlayback, ambientHold);
      return;
    }

    const cards = timeline(canvas.clientWidth, canvas.clientHeight, textBounds());
    let beganAt;

    function animate(now) {
      beganAt ??= now;
      const elapsed = now - beganAt;
      if (elapsed >= runLength) {
        stopPlayback();
        return;
      }

      paint(image, cards.filter(({ start, end }) => elapsed >= start && elapsed < end), textBounds());
      current.frame = requestAnimationFrame(animate);
    }

    current.frame = requestAnimationFrame(animate);
  }

  function ambientTick() {
    if (!playback && !layout.classList.contains("is-collage-hovered")) {
      const choices = ambientMedia.filter(source => !lastAmbientSources.includes(source));
      const count = 2 + Math.floor(Math.random() * 2);
      lastAmbientSources = shuffled(choices).slice(0, count);
      play("ambient", lastAmbientSources);
    }
    ambientTimer = setTimeout(ambientTick, ambientIntervals[ambientCycle]);
    ambientCycle = (ambientCycle + 1) % ambientIntervals.length;
  }

  function scheduleAmbient() {
    clearTimeout(ambientTimer);
    if (playback?.kind === "ambient") stopPlayback();
    if (!document.hidden && !reducedMotion.matches) {
      ambientCycle = 0;
      ambientTimer = setTimeout(ambientTick, 300);
    }
  }

  for (const project of projects) {
    const sources = homeCollageMedia[project.getAttribute("href")];
    if (!sources?.length) continue;
    project.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") play("project", sources);
    });
    project.addEventListener("pointerleave", event => {
      if (event.pointerType === "mouse" && playback?.sources === sources) stopPlayback();
    });
  }
  trigger.addEventListener("pointerenter", event => {
    if (event.pointerType !== "mouse") return;
    layout.classList.add("is-collage-hovered");
    play("intro");
  });
  trigger.addEventListener("pointerleave", event => {
    if (event.pointerType === "mouse") layout.classList.remove("is-collage-hovered");
  });
  trigger.addEventListener("click", () => {
    layout.classList.add("is-collage-activated");
    clearTimeout(detailsTimeout);
    detailsTimeout = setTimeout(() => layout.classList.remove("is-collage-activated"), runLength);
    play("intro");
  });
  window.addEventListener("resize", () => playback?.redraw?.(true));
  window.addEventListener("scroll", () => playback?.redraw?.(), { passive: true });
  document.addEventListener("visibilitychange", scheduleAmbient);
  reducedMotion.addEventListener("change", scheduleAmbient);
  loadImages();
  scheduleAmbient();
})();
