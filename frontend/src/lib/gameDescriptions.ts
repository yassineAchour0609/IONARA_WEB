import type { GameDescription, Product } from '@/types';
import games from './game-descriptions.json';
import { findGame } from './gameName.mjs';

// Read on the server only, so the page carries the text of its own game and not the whole file.
export function descriptionFor(product: Product): GameDescription | undefined {
  // Several amounts or a list of games: not a single game.
  if (product.plans?.length || product.libraryCount) return undefined;
  const game = (findGame(games, product.title) as (typeof games)[number] | undefined);
  return game && { fr: game.fr, en: game.en, ar: game.ar };
}
