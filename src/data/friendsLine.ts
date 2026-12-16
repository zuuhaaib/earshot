/** "Maya, Tobi and 3 others listen to Big Thief". */
export function friendsLine(names: string[], artist: string): string {
  const [a, b, c] = names.map((n) => n.split(' ')[0]);
  const rest = names.length - 2;
  const who = names.length < 2 ? a : names.length === 2 ? `${a} and ${b}` : rest === 1 ? `${a}, ${b} and ${c}` : `${a}, ${b} and ${rest} others`;
  return `${who} ${names.length === 1 ? 'listens' : 'listen'} to ${artist}`;
}
