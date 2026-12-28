/**
 * The dates still ahead that a person's files name: a lease that ends, a
 * flight, the day a bill is charged.
 *
 * Found by the shape of a date and by nothing else. No model is asked, so it
 * costs nothing, says nothing the file does not, and is the same every time.
 * What the date is for is left to the file's own words beside it: a pattern
 * cannot know, and a guess about a deadline is worse than none.
 */

const MONTHS = [
  ['january', 'jan', 'enero', 'января'],
  ['february', 'feb', 'febrero', 'февраля'],
  ['march', 'mar', 'marzo', 'марта'],
  ['april', 'apr', 'abril', 'апреля'],
  ['may', 'mayo', 'мая'],
  ['june', 'jun', 'junio', 'июня'],
  ['july', 'jul', 'julio', 'июля'],
  ['august', 'aug', 'agosto', 'августа'],
  ['september', 'sept', 'sep', 'septiembre', 'setiembre', 'сентября'],
  ['october', 'oct', 'octubre', 'октября'],
  ['november', 'nov', 'noviembre', 'ноября'],
  ['december', 'dec', 'diciembre', 'декабря'],
];
const MONTH = MONTHS.flat().join('|');
const YEAR = '(?<y>20\\d\\d)(?!\\d)';

/* 2027-01-31; 31 January 2027, 31 de enero de 2027, 31 января 2027;
   January 31, 2027; 31.01.2027, 31/01/2027. White space is any: the text of a
   PDF breaks its lines anywhere. */
const SHAPES = [
  `(?<!\\d)(?<y>20\\d\\d)-(?<m>\\d\\d)-(?<d>\\d\\d)(?!\\d)`,
  `(?<!\\d)(?<d>\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(?:de|of))?\\s+(?<name>${MONTH})\\.?,?(?:\\s+del?)?\\s+${YEAR}`,
  `(?<!\\p{L})(?<name>${MONTH})\\.?\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?,?\\s+${YEAR}`,
  `(?<!\\d)(?<a>\\d{1,2})(?<dot>[./-])(?<b>\\d{1,2})\\k<dot>${YEAR}`,
].map((shape) => new RegExp(shape, 'giu'));

/** Day and month of a date written in digits, or null where it can be read
 *  both ways: 03/04/2027 is April in Madrid and March in New York. A date
 *  with dots puts the day first everywhere. */
function dayAndMonth(a: number, b: number, dot: string): [day: number, month: number] | null {
  if (dot === '.' || a > 12 || a === b) return [a, b];
  return b > 12 ? [b, a] : null;
}

/** A day as `2027-01-31`: compared as text, and in no time zone. */
export type Day = string;

/** Today, where the person is. */
export const today = (): Day => new Date().toLocaleDateString('sv');

/** Midnight of a day here, for saying it or counting to it. */
export const atMidnight = (day: Day): Date => new Date(`${day}T00:00:00`);

/** Every date in a text that exists in the calendar, and where it stands. */
function datesIn(text: string): { day: Day; start: number; end: number }[] {
  return SHAPES.flatMap((shape) =>
    [...text.matchAll(shape)].flatMap((match) => {
      const { y, m, d, name, a, b, dot } = match.groups!;
      const digits = a && b && dot ? dayAndMonth(+a, +b, dot) : null;
      const date = +(d ?? digits?.[0] ?? 0);
      const month = name
        ? MONTHS.findIndex((names) => names.includes(name.toLowerCase())) + 1
        : +(m ?? digits?.[1] ?? 0);
      // 31 February rolls over into March, and is then not what was written.
      const real = new Date(Date.UTC(+y!, month - 1, date));
      if (month < 1 || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== date) return [];
      return {
        day: real.toISOString().slice(0, 10),
        start: match.index,
        end: match.index + match[0].length,
      };
    })
  );
}

/** How much of a line stands on either side of its date. */
const AROUND = 90;

/** The line a date stands in; of a long one, the words around the date. */
function lineAround(text: string, start: number, end: number): string {
  const lineStart = text.lastIndexOf('\n', start) + 1;
  const lineEnd = `${text}\n`.indexOf('\n', end);
  let line = text.slice(Math.max(lineStart, start - AROUND), Math.min(lineEnd, end + AROUND));
  // Cut short, it can begin or end inside a word: that word goes.
  if (start - AROUND > lineStart) line = line.replace(/^\S*\s/, '… ');
  if (end + AROUND < lineEnd) line = line.replace(/\s\S*$/, ' …');
  return line.replace(/\s+/g, ' ').trim();
}

/** A piece of a file's text, as the index keeps it. */
export interface Piece {
  fileId: string;
  fileName: string;
  content: string;
}

export interface DateAhead {
  day: Day;
  fileId: string;
  fileName: string;
  /** The file's own words around the date. */
  line: string;
}

/** The dates from `from` on, soonest first, each once for a file: pieces
 *  overlap, and a contract says its last day more than once. */
export function datesAhead(pieces: Piece[], from: Day): DateAhead[] {
  const found = new Map<string, DateAhead>();
  for (const { fileId, fileName, content } of pieces) {
    for (const { day, start, end } of datesIn(content)) {
      const key = `${day} ${fileId}`;
      if (day < from || found.has(key)) continue;
      found.set(key, { day, fileId, fileName, line: lineAround(content, start, end) });
    }
  }
  return [...found.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** What a year from now on looks like, for the database to look for: this
 *  year and the ten after it, which is as long as a passport lasts. */
export function yearsAhead(from: Day): string {
  const first = +from.slice(0, 4);
  return `(${Array.from({ length: 11 }, (_, i) => first + i).join('|')})`;
}

/** A date as a calendar file (RFC 5545): a whole day, with a reminder a week
 *  before for the calendars that keep one. */
export function calendarFile({ day, fileId, fileName, line }: DateAhead): string {
  const text = (value: string) => value.replace(/[\\;,]/g, '\\$&').replace(/\s+/g, ' ');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cloud Storage App//Dates ahead//EN',
    'BEGIN:VEVENT',
    `UID:${day}-${fileId}@cloud-storage-app`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;VALUE=DATE:${day.replace(/-/g, '')}`,
    `SUMMARY:${text(fileName)}`,
    `DESCRIPTION:${text(line)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(fileName)}`,
    'TRIGGER:-P7D',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
