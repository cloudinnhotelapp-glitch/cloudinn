// Tells the sidebar and the Favourites page that the user's favourites changed in the other one, so both show the same
// list without a reload (owner request 2026-12-04: sidebar stars and the Favourites page share one list).

export const FAVOURITES_CHANGED = 'hms:favourites-changed';

// Announces that the favourites were saved.
export function announceFavouritesChanged(): void {
  window.dispatchEvent(new Event(FAVOURITES_CHANGED));
}
