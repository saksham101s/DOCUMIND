/** Parse complete SSE events out of a buffer; returns events and the unconsumed tail. */
export function parseSseEvents(buffer: string): {
  events: { event: string; data: unknown }[];
  rest: string;
} {
  const parts = buffer.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: { event: string; data: unknown }[] = [];
  for (const part of parts) {
    const lines = part.split("\n");
    const eventLine = lines.find((l) => l.startsWith("event: "));
    const dataLine = lines.find((l) => l.startsWith("data: "));
    if (!eventLine || !dataLine) continue;
    try {
      events.push({ event: eventLine.slice(7), data: JSON.parse(dataLine.slice(6)) });
    } catch {
      // skip malformed event
    }
  }
  return { events, rest };
}
