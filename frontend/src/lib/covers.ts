import manifest from './covers.json';

// Store covers built by scripts/make-covers.mjs from the product visuals: the game art
// cropped out of the Instagram posters, as light WebP files. Images without a cover
// (gift card artwork, uploads from the admin panel) are shown as they are.
type Cover = { src: string; color: string };
const covers = manifest as Record<string, Cover>;

function find(image: string): Cover | undefined {
  if (!image) return undefined;
  try { return covers[decodeURI(image)] || covers[image]; } catch { return covers[image]; }
}

/** Image to show for a product in the store: its cover when one was built, else the image itself. */
export const coverSrc = (image: string) => find(image)?.src || image;

/** Dark accent colour of the cover, used to tint the home spotlight. */
export const coverColor = (image: string) => find(image)?.color;

const colors = new Map(Object.values(covers).map(cover => [cover.src, cover.color]));
/** Same colour, from the cover itself as an <img> shows it. */
export const colorOfCover = (src: string) => colors.get(src);
