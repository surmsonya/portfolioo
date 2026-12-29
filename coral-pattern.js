(() => {
  const layer = document.querySelector(".coral-pattern-layer");
  const svg = layer.querySelector(".coral-pattern");
  const description = document.querySelector(".project-layout > .description");
  const svgNamespace = svg.namespaceURI;
  const canAnimate = matchMedia("(width > 760px) and (height >= 480px) and (prefers-reduced-motion: no-preference)");

  // The large, overlapping polyps are based on the green and pink shapes on the cover.
  const largePatterns = [
    {
      color: "#84a73e",
      dots: [[42, 133, 24], [65, 113, 24], [83, 87, 24], [107, 64, 21], [126, 46, 19], [60, 58, 22], [45, 33, 19]],
    },
    {
      color: "#ca8998",
      dots: [[50, 35, 25], [74, 52, 24], [93, 79, 26], [90, 112, 23], [109, 141, 25]],
    },
  ];

  // The branches and dotted fan follow the patterns on pages 005 and 008.
  const branches = [
    [[109, 172], [113, 161], [117, 150], [121, 139], [124, 128], [130, 117], [137, 108], [144, 99], [153, 91], [161, 82], [164, 71], [162, 60], [168, 50], [175, 41]],
    [[106, 145], [95, 140], [85, 134], [75, 135], [64, 130], [55, 121]],
    [[115, 121], [108, 111], [100, 103], [90, 99], [79, 95], [67, 94], [57, 89]],
    [[106, 110], [105, 99], [101, 88], [94, 80], [88, 70], [89, 59]],
    [[132, 114], [129, 103], [124, 93], [124, 82], [128, 71], [123, 61], [120, 50]],
    [[143, 101], [154, 104], [165, 104], [175, 98], [183, 89], [192, 84]],
    [[173, 79], [183, 74], [191, 66], [196, 56]],
  ];
  const fan = [
    [[44, 58], [49, 72], [52, 86], [56, 100], [58, 114]],
    [[63, 54], [72, 69], [78, 83], [83, 98], [87, 113], [94, 127]],
    [[81, 46], [92, 63], [102, 79], [108, 95], [112, 111], [120, 126], [130, 139], [141, 152]],
    [[104, 39], [118, 52], [130, 66], [139, 81], [147, 96], [158, 109], [170, 119], [181, 130]],
    [[132, 36], [149, 45], [164, 55], [178, 67], [190, 80], [201, 95]],
    [[161, 34], [178, 39], [194, 47], [208, 56]],
  ];

  // Staggered rows of orange polyps, as on page 018. Each x marks a circle.
  const colony = [
    ".xxxxx.......",
    "xxxxxxx..xxxx",
    "xxxxxxxxxxxx.",
    "....xxxxxxx..",
    ".....xxxxx...",
    "......xxxxx..",
    "xx...xxx.xxx.",
    "xxx.xxx...xx.",
    ".....x....xx.",
    "....x....xx..",
    "...x....xx...",
  ];

  const smallPatterns = [
    {
      color: "#ac708e",
      dots: fan.flat().map(([x, y]) => [x, y, 4.5]),
    },
    {
      color: "#e8cf34",
      dots: branches.flat().map(([x, y]) => [x, y, 5.5]),
    },
    {
      color: "#ca7534",
      dots: colony.flatMap((row, y) => Array.from(row).flatMap((cell, x) => cell === "x"
        ? [[28 + x * 14 + (y % 2) * 7, 37 + y * 12, 6]]
        : [])).reverse(),
    },
  ];

  const holdTime = 2000;
  const streams = [
    {
      patterns: largePatterns,
      positions: [[-38, 44], [4, 13], [-10, 118]],
      scale: 1.3,
      start: 300, drawStep: 235, eraseStep: 155, pause: 1300,
      nextPattern: 0, nextPosition: 0,
    },
    {
      patterns: smallPatterns,
      positions: [[99, 62], [65, 119], [101, 149], [111, 20]],
      scale: 0.98,
      start: 950, drawStep: 27, eraseStep: 22, pause: 750,
      nextPattern: 0, nextPosition: 0,
    },
  ];

  function drawPattern(stream) {
    const { color, dots } = stream.patterns[stream.nextPattern];
    const [x, y] = stream.positions[stream.nextPosition];
    stream.nextPattern = (stream.nextPattern + 1) % stream.patterns.length;
    stream.nextPosition = (stream.nextPosition + 1) % stream.positions.length;

    const group = document.createElementNS(svgNamespace, "g");
    group.setAttribute("fill", color);
    group.setAttribute("transform", `translate(${x} ${y}) scale(${stream.scale})`);
    svg.append(group);

    // Double the start-to-start interval while keeping the drawing and erasing speeds.
    const visibleTime = (dots.length - 1) * (stream.drawStep + stream.eraseStep) + holdTime;
    const pause = visibleTime + 2 * stream.pause;
    let dotIndex = 0;

    function addDot() {
      const [x, y, radius] = dots[dotIndex++];
      const circle = document.createElementNS(svgNamespace, "circle");
      circle.setAttribute("cx", x);
      circle.setAttribute("cy", y);
      circle.setAttribute("r", radius);
      group.append(circle);
      stream.timer = dotIndex < dots.length
        ? setTimeout(addDot, stream.drawStep)
        : setTimeout(removeDot, holdTime);
    }

    function removeDot() {
      group.lastElementChild.remove();
      if (group.childElementCount) {
        stream.timer = setTimeout(removeDot, stream.eraseStep);
      } else {
        group.remove();
        stream.timer = setTimeout(drawPattern, pause, stream);
      }
    }

    addDot();
  }

  function sizePattern() {
    const { right, bottom } = description.getBoundingClientRect();
    layer.style.setProperty("--coral-width", `${right}px`);
    layer.style.setProperty("--coral-top", `${bottom}px`);
  }

  function updateAnimation() {
    const enabled = canAnimate.matches;
    layer.hidden = !enabled;
    if (enabled) sizePattern();
    svg.replaceChildren();
    for (const stream of streams) {
      clearTimeout(stream.timer);
      if (enabled && !document.hidden) {
        stream.timer = setTimeout(drawPattern, stream.start, stream);
      }
    }
  }

  canAnimate.addEventListener("change", updateAnimation);
  document.addEventListener("visibilitychange", updateAnimation);
  window.addEventListener("resize", sizePattern);
  new ResizeObserver(sizePattern).observe(description);
  updateAnimation();
})();
