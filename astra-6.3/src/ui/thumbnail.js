// Local WebGL studio renders. Showing these requires no additional GPU contexts.
export function thumbnail(id, color) {
  const img = document.createElement('img');
  const file = id + '-' + color;
  img.src = new URL(`./thumbs/${file}.webp`, import.meta.url).href;
  img.alt = '';
  img.draggable = false;
  return img;
}
