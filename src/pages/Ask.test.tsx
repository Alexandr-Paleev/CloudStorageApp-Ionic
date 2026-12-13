import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import Ask from './Ask';
import { citedNumbers } from '../utils/citations';
import { renderWithProviders } from '../test/utils';
import { whereHotjarWouldRead } from '../test/hotjar';
import { whereSentryWouldRead } from '../test/sentry';
import { HttpError } from '../utils/http.utils';
import type { AnswerEvent } from '../services/ai.service';

const { ask, auth } = vi.hoisted(() => ({
  ask: vi.fn(),
  auth: { user: { id: 'user-1', email: 'person@example.com' } },
}));

vi.mock('../services/ai.service', () => ({ default: { ask } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));

const SOURCES = [
  {
    n: 1,
    fileId: 'f-1',
    fileName: 'lease.pdf',
    addedAt: '2026-03-12T09:30:00Z',
    chunkIndex: 2,
    content: 'The lease ends on 31 January 2027.',
  },
  {
    n: 2,
    fileId: 'f-2',
    fileName: 'bill.pdf',
    addedAt: null,
    chunkIndex: 0,
    content: 'Total: 86,40 euros.',
  },
];

/** An answer the route streams: these lines, in order. */
const answering =
  (...events: AnswerEvent[]) =>
  async (_q: string, onEvent: (e: AnswerEvent) => void) => {
    for (const event of events) onEvent(event);
  };

function show() {
  return renderWithProviders(
    <Routes>
      <Route path="/ask" element={<Ask />} />
      <Route path="/file/:fileId" element={<p>File page</p>} />
      <Route path="/dashboard" element={<p>Dashboard page</p>} />
    </Routes>,
    { route: '/ask' }
  );
}

function askAloud(question: string) {
  fireEvent.change(screen.getByTestId('ask-question'), { target: { value: question } });
  fireEvent.click(screen.getByTestId('ask-send'));
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: 'user-1', email: 'person@example.com' };
  ask.mockImplementation(
    answering(
      { type: 'sources', model: 'm', sources: SOURCES },
      { type: 'text', text: 'Your lease ends on 31 January 2027 ' },
      { type: 'text', text: '[1].' },
      { type: 'done' }
    )
  );
});

describe('Ask', () => {
  it('shows the answer as it is written, with the source it cites', async () => {
    show();
    askAloud('  When does my lease end?  ');

    expect(await screen.findByText(/Your lease ends on 31 January 2027/)).toBeInTheDocument();
    expect(ask).toHaveBeenCalledWith(
      'When does my lease end?',
      expect.any(Function),
      expect.any(AbortSignal)
    );
    const sources = screen.getByRole('list', { name: 'Sources' });
    expect(sources).toHaveTextContent('[1] lease.pdf');
    expect(sources).toHaveTextContent('The lease ends on 31 January 2027.');
    // Only what the answer cites: the bill was read, and is not what it says.
    expect(sources).not.toHaveTextContent('bill.pdf');
  });

  it('says when each cited file was added, and nothing where the date is gone', async () => {
    ask.mockImplementation(
      answering(
        { type: 'sources', model: 'm', sources: SOURCES },
        { type: 'text', text: 'The lease [1], the bill [2].' },
        { type: 'done' }
      )
    );
    show();
    askAloud('What do my files say?');

    await screen.findByRole('list', { name: 'Sources' });
    const [lease, bill] = within(screen.getByRole('list', { name: 'Sources' })).getAllByRole(
      'listitem'
    );
    // The upload's date, which is all the app knows: hence "added", not "dated".
    const added = new Date(SOURCES[0]!.addedAt!).toLocaleDateString();
    expect(lease).toHaveTextContent(`[1] lease.pdf · added ${added}`);
    // The bill was removed while the question was answered.
    expect(bill).toHaveTextContent('[2] bill.pdf');
    expect(bill).not.toHaveTextContent('added');
  });

  describe('files alike (migration 029)', () => {
    const OLD_LEASE = {
      fileId: 'f-1',
      similarId: 'f-7',
      similarName: 'lease-2025.pdf',
      similarAddedAt: '2025-03-01T10:00:00Z',
      similarity: 0.91,
    };
    const answeringWith = (text: string, files: (typeof OLD_LEASE)[]) =>
      ask.mockImplementation(
        answering(
          { type: 'sources', model: 'm', sources: SOURCES },
          { type: 'text', text },
          { type: 'alike', files },
          { type: 'done' }
        )
      );
    const day = (iso: string) => new Date(iso).toLocaleDateString();

    it('names a file like the one cited, though the answer never read it', async () => {
      answeringWith('Your lease ends on 31 January 2027 [1].', [OLD_LEASE]);
      show();
      askAloud('When does my lease end?');

      const note = await screen.findByRole('note', { name: 'Similar files' });
      expect(note).toHaveTextContent('may be versions of one document that say different things');
      expect(note).toHaveTextContent(
        `lease.pdf, added ${day(SOURCES[0]!.addedAt!)} — lease-2025.pdf, added ${day(OLD_LEASE.similarAddedAt)}`
      );
    });

    it('names two cited files that are alike once', async () => {
      answeringWith('The lease [1], the bill [2].', [
        { ...OLD_LEASE, similarId: 'f-2', similarName: 'bill.pdf' },
        { ...OLD_LEASE, fileId: 'f-2', similarId: 'f-1', similarName: 'lease.pdf' },
      ]);
      show();
      askAloud('What do my files say?');

      const note = await screen.findByRole('note', { name: 'Similar files' });
      expect(within(note).getAllByRole('listitem')).toHaveLength(1);
    });

    it('says nothing of a file alike one the answer does not cite', async () => {
      // The bill was read, and is like another; the answer cites only the lease.
      answeringWith('Your lease ends on 31 January 2027 [1].', [{ ...OLD_LEASE, fileId: 'f-2' }]);
      show();
      askAloud('When does my lease end?');

      await screen.findByRole('list', { name: 'Sources' });
      expect(screen.queryByRole('note', { name: 'Similar files' })).not.toBeInTheDocument();
    });
  });

  it('opens the file a citation points at', async () => {
    show();
    askAloud('When does my lease end?');

    // Read out as "Source 1: lease.pdf", though only the 1 is shown.
    const cite = (await screen.findByText(': lease.pdf')).closest('button')!;
    expect(cite).toHaveTextContent('Source 1: lease.pdf');
    fireEvent.click(cite);

    expect(await screen.findByText('File page')).toBeInTheDocument();
  });

  /* The answer is a model's writing about a file, and a file can ask a model
     to write anything. */
  it('shows the answer as text, never as markup', async () => {
    ask.mockImplementation(
      answering(
        { type: 'sources', model: 'm', sources: SOURCES },
        { type: 'text', text: '<img src=x onerror="alert(1)"> [1]' },
        { type: 'done' }
      )
    );
    const { container } = show();
    askAloud('Anything?');

    expect(await screen.findByText(/<img src=x onerror="alert\(1\)">/)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('says what to do when nothing is indexed', async () => {
    ask.mockImplementation(
      answering({ type: 'sources', model: 'm', sources: [] }, { type: 'done', empty: true })
    );
    show();
    askAloud('When does my lease end?');

    expect(await screen.findByText(/None of your files are indexed yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Index them on the dashboard'));
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('says when the person can ask again, as the limit said it', async () => {
    ask.mockRejectedValue(
      new HttpError(
        'You have asked as many questions today as a day allows. Searching still works. You can try again after 01:00.',
        429
      )
    );
    show();
    askAloud('When does my lease end?');

    expect(await screen.findByRole('alert')).toHaveTextContent('You can try again after 01:00.');
  });

  it('says plainly where the site cannot answer at all', async () => {
    ask.mockRejectedValue(new HttpError('No AI provider is configured — set …', 501));
    show();
    askAloud('When does my lease end?');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Questions are not available on this site.'
    );
  });

  it('says so when the answer breaks off after it began', async () => {
    ask.mockImplementation(
      answering(
        { type: 'sources', model: 'm', sources: SOURCES },
        { type: 'text', text: 'Your lease' },
        { type: 'error', message: 'The answer could not be finished. Try asking again.' }
      )
    );
    show();
    askAloud('When does my lease end?');

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be finished');
    expect(screen.getByText('Your lease')).toBeInTheDocument();
  });

  it('says so when the connection ends without the last line', async () => {
    ask.mockImplementation(
      answering({ type: 'sources', model: 'm', sources: SOURCES }, { type: 'text', text: 'Your' })
    );
    show();
    askAloud('When does my lease end?');

    expect(await screen.findByRole('alert')).toHaveTextContent('cut off');
  });

  describe('Stop', () => {
    /** An answer that writes one word and then waits, until it is stopped. */
    const hanging = () => {
      let seen: AbortSignal | undefined;
      ask.mockImplementation(
        (_q: string, onEvent: (e: AnswerEvent) => void, signal: AbortSignal) =>
          new Promise<void>((_resolve, reject) => {
            seen = signal;
            onEvent({ type: 'sources', model: 'm', sources: SOURCES });
            onEvent({ type: 'text', text: 'Your lease ends [1]' });
            signal.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError'))
            );
          })
      );
      return () => seen;
    };

    it('ends the request, keeps what was written, and says it stopped', async () => {
      const signal = hanging();
      show();
      askAloud('When does my lease end?');

      fireEvent.click(await screen.findByTestId('ask-stop'));

      expect(await screen.findByText('Stopped.')).toBeInTheDocument();
      expect(signal()?.aborted).toBe(true);
      expect(screen.getByText(/Your lease ends/)).toBeInTheDocument();
      expect(screen.getByRole('list', { name: 'Sources' })).toHaveTextContent('lease.pdf');
      expect(screen.getByTestId('ask-send')).toBeInTheDocument();
    });

    it('happens on leaving the page, too: nobody reads the rest', async () => {
      const signal = hanging();
      const { unmount } = show();
      askAloud('When does my lease end?');
      await screen.findByTestId('ask-stop');

      unmount();

      expect(signal()?.aborted).toBe(true);
    });
  });

  it('asks on Enter, and keeps Shift+Enter for a new line', async () => {
    show();
    const box = screen.getByTestId('ask-question');
    fireEvent.change(box, { target: { value: 'When does my lease end?' } });

    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    expect(ask).not.toHaveBeenCalled();

    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
  });

  /* Typing Chinese or Japanese, Enter picks the word; the question goes on. */
  it('leaves an Enter that ends a composed word to the keyboard', async () => {
    show();
    const box = screen.getByTestId('ask-question');
    fireEvent.change(box, { target: { value: '租约什么时候' } });

    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });

    await act(() => Promise.resolve());
    expect(ask).not.toHaveBeenCalled();
  });

  /* A demo account's files come indexed: a visitor can see an answer cross
     languages and cite its file with one tap, before typing anything. */
  it('offers a demo account questions to tap, and asks the one tapped', async () => {
    auth.user = { id: 'user-2', email: 'demo-1763640000000-abc123@example.com' };
    show();

    const examples = within(screen.getByRole('group', { name: 'Questions to try' })).getAllByRole(
      'button'
    );
    expect(examples.map((b) => b.textContent)).toEqual([
      'When does my lease end?',
      'How much was the March electricity bill?',
      'What time does my flight to Lisbon leave?',
    ]);

    fireEvent.click(examples[0]!);

    await waitFor(() =>
      expect(ask).toHaveBeenCalledWith(
        'When does my lease end?',
        expect.any(Function),
        expect.anything()
      )
    );
    expect(await screen.findByText(/Your lease ends on 31 January 2027/)).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Questions to try' })).not.toBeInTheDocument();
  });

  it('offers no ready questions to an account that is not a demo', () => {
    show();
    expect(screen.queryByRole('group', { name: 'Questions to try' })).not.toBeInTheDocument();
  });

  it('asks nothing for an empty question', async () => {
    show();
    fireEvent.change(screen.getByTestId('ask-question'), { target: { value: '   ' } });
    fireEvent.keyDown(screen.getByTestId('ask-question'), { key: 'Enter' });

    await act(() => Promise.resolve());
    expect(ask).not.toHaveBeenCalled();
  });

  /* The question, the answer and the files' names are the owner's. */
  it('lets neither Hotjar nor Sentry read what was asked, answered or cited', async () => {
    ask.mockImplementation(
      answering(
        { type: 'sources', model: 'm', sources: SOURCES },
        { type: 'text', text: 'Your lease ends on 31 January 2027 [1].' },
        {
          type: 'alike',
          files: [
            {
              fileId: 'f-1',
              similarId: 'f-7',
              similarName: 'lease-2025.pdf',
              similarAddedAt: '2025-03-01T10:00:00Z',
              similarity: 0.91,
            },
          ],
        },
        { type: 'done' }
      )
    );
    show();
    askAloud('Until when is my flat rented?');
    await screen.findByRole('note', { name: 'Similar files' });

    for (const text of ['my flat rented', 'Your lease ends', 'lease.pdf', 'lease-2025.pdf']) {
      expect(whereHotjarWouldRead(text)).toEqual([]);
      expect(whereSentryWouldRead(text)).toEqual([]);
    }
  });
});

describe('citedNumbers', () => {
  it('lists each cited number once, in the order first cited', () => {
    expect(citedNumbers('A [2]. B [1][2]. C [3].')).toEqual([2, 1, 3]);
    expect(citedNumbers('Your files don’t say.')).toEqual([]);
  });
});
