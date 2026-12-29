// Shared between app/collection/[folderId].tsx (the hero banner itself)
// and components/collection/folder-cover-adjuster.tsx (the pan/zoom
// composer) — both MUST use the exact same aspect ratio for the adjuster
// to be truly WYSIWYG. Square (1:1) since the Collection detail redesign —
// the saved crop (folders.cover_crop) is a focal point + relative zoom, so
// existing crops keep their focal point in the square frame; nothing stored
// changes. Square corners (0), matching this screen's own grid.
export const FOLDER_COVER_ASPECT_RATIO = 1;
export const FOLDER_COVER_RADIUS = 0;
