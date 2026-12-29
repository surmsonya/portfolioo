(() => {
  const clips = document.querySelectorAll(".project-clip[data-src]");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const visible = new Set();

  function playClip(clip) {
    clip.play().catch(error => {
      if (error.name === "NotAllowedError") clip.controls = true;
    });
  }

  const observer = new IntersectionObserver(entries => {
    for (const { target: clip, intersectionRatio } of entries) {
      if (intersectionRatio < 0.1) {
        visible.delete(clip);
        clip.pause();
        continue;
      }

      visible.add(clip);
      if (!clip.hasAttribute("src")) clip.src = clip.dataset.src;
      if (!reducedMotion.matches) playClip(clip);
    }
  }, { threshold: 0.1 });

  function updateMotion() {
    for (const clip of clips) {
      clip.controls = reducedMotion.matches;
      if (reducedMotion.matches) clip.pause();
      else if (visible.has(clip)) playClip(clip);
    }
  }

  reducedMotion.addEventListener("change", updateMotion);
  updateMotion();
  for (const clip of clips) observer.observe(clip);
})();
