const book = document.querySelector(".book-viewer");
const spread = book.querySelector(".book-viewer__pages");
const rightPage = spread.querySelector("img");
const leftPage = rightPage.cloneNode();
leftPage.classList.remove("book-viewer__page--right");
leftPage.hidden = true;
spread.prepend(leftPage);

const totalPages = Number(book.dataset.pageCount);
const originalSrc = rightPage.getAttribute("src");
const originalSrcset = rightPage.getAttribute("srcset");
let firstPage = 1;
let swipeStart = null;

const controls = document.createElement("figcaption");
controls.className = "book-viewer__controls";
controls.innerHTML = `
  <button type="button" aria-label="предыдущий разворот">←</button>
  <output aria-live="polite" aria-atomic="true"></output>
  <button type="button" aria-label="следующий разворот">→</button>
`;
book.append(controls);
book.tabIndex = 0;

const [previous, next] = controls.querySelectorAll("button");
const position = controls.querySelector("output");

function showPage(image, number) {
  image.hidden = number === null;
  if (image.hidden) return;

  const fileNumber = String(number).padStart(3, "0");
  image.alt = number === 1 ? "обложка" : `страница ${number}`;
  image.srcset = originalSrcset.replaceAll("/001", `/${fileNumber}`);
  image.src = originalSrc.replace("/001", `/${fileNumber}`);
}

function renderSpread() {
  const lastPage = firstPage === 1 ? 1 : Math.min(firstPage + 1, totalPages);
  showPage(leftPage, firstPage === 1 ? null : firstPage);
  showPage(rightPage, firstPage !== 1 && firstPage === lastPage ? null : lastPage);

  const range = firstPage === lastPage ? firstPage : `${firstPage}–${lastPage}`;
  position.textContent = `${range} / ${totalPages}`;
  previous.setAttribute("aria-disabled", firstPage === 1);
  next.setAttribute("aria-disabled", lastPage === totalPages);
}

function turn(direction) {
  const step = firstPage === 1 || (firstPage === 2 && direction === -1) ? 1 : 2;
  const target = firstPage + direction * step;
  if (target < 1 || target > totalPages) return;

  firstPage = target;
  renderSpread();
}

previous.addEventListener("click", () => turn(-1));
next.addEventListener("click", () => turn(1));

book.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

  event.preventDefault();
  turn(event.key === "ArrowLeft" ? -1 : 1);
});

spread.addEventListener("pointerdown", event => {
  if (event.pointerType !== "touch") return;
  swipeStart = event.isPrimary ? event : null;
});

spread.addEventListener("pointercancel", () => {
  swipeStart = null;
});

spread.addEventListener("pointerup", event => {
  if (!swipeStart || event.pointerId !== swipeStart.pointerId) return;

  const horizontal = event.clientX - swipeStart.clientX;
  const vertical = event.clientY - swipeStart.clientY;
  swipeStart = null;

  if (Math.abs(horizontal) > Math.max(40, Math.abs(vertical) * 1.5)) {
    turn(horizontal < 0 ? 1 : -1);
  }
});

renderSpread();
