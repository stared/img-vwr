export const MOVIE_EXTENSIONS = ["mov"];

export function isMovie(path: string): boolean {
  const dot = path.lastIndexOf(".");
  return dot >= 0 && MOVIE_EXTENSIONS.includes(path.slice(dot + 1).toLowerCase());
}
