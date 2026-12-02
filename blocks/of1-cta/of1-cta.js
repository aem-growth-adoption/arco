/**
 * OF1 CTA — a heading, a short text and one button.
 * Rows: h2, p, p > a. The text may hold OF1 generation markers; the proxy
 * replaces them, otherwise the default text is shown.
 * @param {Element} block The block element
 */
export default function decorate(block) {
  const link = block.querySelector('a');
  if (link) {
    link.classList.add('button');
    link.closest('p')?.classList.add('button-container');
  }
}
