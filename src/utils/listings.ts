import type { Listing } from '../types';
import type { ListingOptions } from '../services/db';
import { ITEM_CATEGORIES } from './constants';

/** Returns today's date in SJSU's local timezone (YYYY-MM-DD). */
export function campusDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Converts preset range filters (today, 3days, 7days, 30days) into inclusive YYYY-MM-DD bounds. */
export function dateBounds(range: string, now = new Date()): { dateFrom?: string; dateTo?: string } {
  if (range === 'all') return {};

  const dateTo = campusDate(now);
  const daysByRange: Record<string, number> = {
    today: 1,
    '3days': 3,
    '7days': 7,
    '30days': 30,
  };
  const days = daysByRange[range];
  if (!days) return {};

  // Anchor at noon UTC so calendar day math stays unaffected by DST transitions.
  const start = new Date(`${dateTo}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { dateFrom: start.toISOString().slice(0, 10), dateTo };
}

/** Validates listing fields for both creation and editing, returning per-field error messages. */
export function listingErrors(
  data: Pick<Listing, 'title' | 'description' | 'photoUrl' | 'category' | 'locationFound' | 'dateFound'>
): Record<string, string> {
  const errors: Record<string, string> = {};

  if (data.title.trim().length < 4) {
    errors.title = 'Title must be at least 4 characters.';
  }
  if (data.description.trim().length < 10) {
    errors.description = 'Description must be at least 10 characters.';
  }
  if (!/^(https?:\/\/|data:image\/(png|jpeg|webp|gif);base64,)/.test(data.photoUrl.trim())) {
    errors.photoUrl = 'Upload a photo or provide an image URL.';
  }
  if (data.photoUrl.length > 7000000) {
    errors.photoUrl = 'Photo must be smaller than 5 MB.';
  }
  if (!ITEM_CATEGORIES.includes(data.category)) {
    errors.category = 'Choose an item category.';
  }
  if (!data.locationFound.trim()) {
    errors.locationFound = 'Location is required.';
  }

  const date = new Date(`${data.dateFound}T12:00:00Z`);
  const validFormat = /^\d{4}-\d{2}-\d{2}$/.test(data.dateFound);
  const validCalendarDate = Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === data.dateFound;
  if (!validFormat || !validCalendarDate) {
    errors.dateFound = 'Provide a valid date.';
  } else if (data.dateFound > campusDate()) {
    errors.dateFound = 'Date found cannot be in the future.';
  }

  return errors;
}

/** Throws a combined validation error if any listing field is invalid. */
export function validateListing(data: Parameters<typeof listingErrors>[0]): void {
  const errors = listingErrors(data);
  if (Object.keys(errors).length) {
    throw new Error(Object.values(errors).join(' '));
  }
}

/**
 * Filters listings by keyword, category, location, and date range,
 * then sorts by keyword relevance (title weighted higher than description) or newest.
 */
export function filterListings(listings: Listing[], options: ListingOptions = {}): Listing[] {
  const words = options.keyword?.trim().toLowerCase().split(/\s+/).filter(Boolean) || [];

  const relevanceScore = (item: Listing) =>
    words.reduce((total, word) => {
      const inTitle = item.title.toLowerCase().includes(word) ? 10 : 0;
      const inDesc = item.description.toLowerCase().includes(word) ? 3 : 0;
      return total + inTitle + inDesc;
    }, 0);

  return listings
    .filter((item) => {
      if (item.isRemoved) return false;
      if (options.finderId && item.finderId !== options.finderId) return false;
      if (!options.includeReturned && !options.finderId && !options.claimantId && item.status === 'Returned') {
        return false;
      }
      if (words.length > 0 && relevanceScore(item) === 0) return false;
      if (options.category && options.category !== 'All' && item.category !== options.category) return false;
      if (options.location && options.location !== 'All' && item.locationFound !== options.location) return false;
      if (options.dateFrom && item.dateFound < options.dateFrom) return false;
      if (options.dateTo && item.dateFound > options.dateTo) return false;
      return true;
    })
    .sort((a, b) => {
      if (options.sort !== 'newest') {
        const scoreDiff = relevanceScore(b) - relevanceScore(a);
        if (scoreDiff !== 0) return scoreDiff;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
}
