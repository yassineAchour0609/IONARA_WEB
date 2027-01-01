// Words of a product title that do not name the game: what is sold, the platform and the edition.
const NOISE = new Set(['compte', 'account', 'cle', 'key', 'jeu', 'game', 'offline', 'online', 'steam', 'epic', 'games', 'rockstar', 'microsoft',
  'pc', 'windows', 'ps4', 'ps5', 'playstation', 'xbox', 'one', 'series', 'x', 's', 'xs', 'edition', 'standard', 'deluxe', 'ultimate', 'premium', 'enhanced', 'global']);

const tokens = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f™®©]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** Comparable name of a game: "Compte GTA V (PC)" and "GTA V" give the same one. */
export const gameKey = value => tokens(value).filter(word => !NOISE.has(word)).join(' ');

/** Entry whose names include the product title, compared as whole names ("Minecraft Dungeons" is not "Minecraft"). */
export function findGame(games, title) {
  const key = gameKey(title);
  return key ? games.find(game => game.names.some(name => gameKey(name) === key)) : undefined;
}
