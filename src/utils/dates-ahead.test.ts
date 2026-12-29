import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calendarFile, datesAhead, yearsAhead } from './dates-ahead';

const NOW = '2026-12-28';

/** The days found in one text, soonest first. */
const days = (content: string, from = NOW) =>
  datesAhead([{ fileId: 'f1', fileName: 'a.txt', content }], from).map((date) => date.day);

describe('datesAhead', () => {
  it.each([
    ['Term of the lease: from 1 February 2026 to 31 January 2027.', '2027-01-31'],
    ['с 1 февраля 2026 года по 31 января 2027 года включительно', '2027-01-31'],
    ['Vigencia: del 1 de febrero de 2026 al 31 de enero de 2027', '2027-01-31'],
    ['Vence el 5 de septiembre del 2027', '2027-09-05'],
    ['14–18 May 2027', '2027-05-18'],
    ['due March 3rd, 2027', '2027-03-03'],
    ['Sept. 9, 2027', '2027-09-09'],
    ['valid until 2027-06-30', '2027-06-30'],
    ['Действителен до 30.06.2027', '2027-06-30'],
    ['Caduca: 30/06/2027', '2027-06-30'],
    ['expires 06/30/2027', '2027-06-30'],
    ['the text of a PDF: 31\nJanuary\n2027', '2027-01-31'],
  ])('reads %s', (text, day) => {
    expect(days(text)).toEqual([day]);
  });

  it.each([
    ['a date that can be read both ways', 'expires 03/04/2027'],
    ['a day the calendar does not have', '31 February 2027 and 2027-13-01 and 40.01.2027'],
    ['a longer number', 'Invoice 12027-01-310, ref 131.01.20271'],
    ['a year alone', 'the plan for 2027, May be'],
    ['a day gone by', '27 December 2026'],
  ])('leaves out %s', (_what, text) => {
    expect(days(text)).toEqual([]);
  });

  it('counts today as ahead', () => {
    expect(days('28 December 2026')).toEqual([NOW]);
  });

  it('puts the soonest first, and says a day once for each file', () => {
    const piece = (fileId: string, content: string) => ({ fileId, fileName: fileId, content });
    const found = datesAhead(
      [
        piece('lease', 'ends 31 January 2027'),
        piece('lease', 'Ends 31.01.2027, as said'),
        piece('car', 'cover to 28 February 2027'),
        piece('home', 'cover to 31 January 2027'),
        piece('bill', 'charged on 2 January 2027'),
      ],
      NOW
    );
    expect(found.map(({ day, fileId }) => `${day} ${fileId}`)).toEqual([
      '2027-01-02 bill',
      '2027-01-31 lease',
      '2027-01-31 home',
      '2027-02-28 car',
    ]);
  });

  it('shows the line the date stands in, and no more of a long one', () => {
    const line = (content: string) =>
      datesAhead([{ fileId: 'f1', fileName: 'a.txt', content }], NOW)[0]!.line;

    expect(line('1. Rent\n2. Ends on 31 January 2027.\n3. Deposit')).toBe(
      '2. Ends on 31 January 2027.'
    );
    const long = line(`${'before '.repeat(40)}31 January 2027 ${'after '.repeat(40)}`);
    expect(long).toMatch(/^… before .*31 January 2027 .*after …$/);
    expect(long.length).toBeLessThan(210);
  });
});

/* The lease's last day was the only one, and the line was to leave the demo
   with it. */
it("has a date ahead in the demo's files long after its lease ends", () => {
  const { files } = JSON.parse(readFileSync(resolve('public/demo/search-index.json'), 'utf8')) as {
    files: Record<string, { pieces: { content: string }[] }>;
  };
  const pieces = Object.entries(files).flatMap(([name, file]) =>
    file.pieces.map(({ content }) => ({ fileId: name, fileName: name, content }))
  );

  expect(datesAhead(pieces, '2028-12-31')).not.toEqual([]);
});

it('looks for this year and the ten after it', () => {
  expect('valid to 2036').toMatch(new RegExp(yearsAhead(NOW)));
  expect('issued in 2025').not.toMatch(new RegExp(yearsAhead(NOW)));
});

it('writes a date as a whole day, with the file’s words made safe', () => {
  const file = calendarFile({
    day: '2027-01-31',
    fileId: 'f1',
    fileName: 'Lease; flat 17.txt',
    line: 'Rent, water\nEND:VEVENT',
  });
  expect(file).toContain('\r\nDTSTART;VALUE=DATE:20270131\r\n');
  expect(file).toContain('\r\nSUMMARY:Lease\\; flat 17.txt\r\n');
  expect(file).toContain('\r\nDESCRIPTION:Rent\\, water END:VEVENT\r\n');
  expect(file.match(/^END:VEVENT/gm)).toHaveLength(1);
});
