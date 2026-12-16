/** First names: "Maya", "Maya and Tobi", "Maya, Tobi and Priya", "Maya, Tobi and 3 others". */
export function someNames(names: string[]): string {
  const [a, b, c] = names.map((n) => n.split(' ')[0]);
  const rest = names.length - 2;
  return names.length < 2 ? a : names.length === 2 ? `${a} and ${b}` : rest === 1 ? `${a}, ${b} and ${c}` : `${a}, ${b} and ${rest} others`;
}

/** "Maya, Tobi and 3 others listen to Big Thief". */
export const friendsLine = (names: string[], artist: string) => `${someNames(names)} ${names.length === 1 ? 'listens' : 'listen'} to ${artist}`;
