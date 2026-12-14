import type { Metadata } from 'next';
import Link from 'next/link';
import { formatStorage } from '@cloud-storage/core/format';
import { TIER_LIMITS } from '@cloud-storage/core/tiers';
import { APP_ORIGIN, REPOSITORY_URL } from '../lib/site';
import { DemoVideo } from './demo-video';
import demo from './demo.module.css';
import styles from './page.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/* The number the app enforces, read from where the app reads it. A figure
   typed into this page would be a second copy, and the limits have drifted
   between copies before. */
const FREE_STORAGE = formatStorage(TIER_LIMITS.free.storage_limit);

const FEATURES = [
  {
    title: 'Questions, answered from your files',
    body:
      'Ask what a lease, a bill or a contract says, in English, Spanish or Russian. The answer ' +
      'cites the pieces of your files it was read from, and names the files that look like ' +
      'other versions of the same document, with the date each was added.',
  },
  {
    title: 'Your assistant can read them too',
    body:
      'Connect Claude, or another MCP client, and it can list, search and ask your files, and ' +
      'nothing else: an assistant only reads, and you take its access back on the account page.',
  },
  {
    title: 'Folders, previews, and several files at once',
    body:
      'Drop a handful of files on the page and they upload one after another, each with ' +
      'its own progress. Folders nest. A PDF or an image opens in place, without a download.',
  },
  {
    title: 'A link that expires, and one you can take back',
    body:
      'Share a file by link, give the link a lifetime, or end it yourself. An image is the ' +
      'exception: whoever has opened it through the link can keep opening it. The server ' +
      'keeps a hash of each link and not the link, so a copy of the database is not a list ' +
      'of working links.',
  },
  {
    title: 'An app, from the browser',
    body:
      'Install it from the browser on a phone or a laptop, and it opens like any other app. ' +
      'There is nothing to download from a store.',
  },
  {
    title: `${FREE_STORAGE} without paying`,
    body:
      `A free account holds ${FREE_STORAGE} of files. It asks for no card, and it is ` +
      'not a trial that ends.',
  },
] as const;

export default function HomePage() {
  return (
    <>
      <section className={styles.hero}>
        <h1>Ask your files, and check the answers.</h1>
        <p className={styles.lead}>
          Cloud Storage answers questions about your files, and its answers cite the pieces they
          were read from. It also searches them by meaning, shares one by a link that expires or
          stops working when you say so, and runs in a browser or installs from there as an app.
        </p>
        <div className={styles.actions}>
          {/* The demo, not the app: a visitor has no account yet, and "Open the app"
              stays at the top of every page for one who has. */}
          <a className={styles.primary} href={`${APP_ORIGIN}/login`}>
            Try the demo
          </a>
          <a className={styles.secondary} href={REPOSITORY_URL}>
            Read the source
          </a>
        </div>
        <p className={styles.note}>
          No sign-up: the button leads to the login page, and <em>Open a demo account</em>, below
          the sign-in buttons, opens one. It is a real account, seeded with a few files you can ask
          questions of, and deleted after 24 hours.
        </p>
        <figure className={demo.demo}>
          {/* A laptop's recording in a browser's window, a phone's in a phone's; the
              styles show the one that fits the window. Fetched only when played, so
              the page does not wait for either; each poster is the answer it ends on. */}
          <div className={demo.window}>
            <div className={demo.windowBar} aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <DemoVideo
              src="/demo-desktop.mp4"
              poster="/demo-desktop-poster.jpg"
              width={1024}
              height={640}
              length="24 s"
            />
          </div>
          <div className={demo.phone}>
            <DemoVideo
              src="/demo.mp4"
              poster="/demo-poster.jpg"
              width={390}
              height={844}
              length="23 s"
            />
          </div>
          <figcaption>
            The demo as it ran on production: from this page to an answer, and the piece of the
            lease it cites.
          </figcaption>
        </figure>
      </section>

      <section className={styles.section} aria-labelledby="what-it-does">
        <h2 id="what-it-does">What it does</h2>
        <ul className={styles.features}>
          {FEATURES.map((feature) => (
            <li key={feature.title}>
              <h3>{feature.title}</h3>
              <p>{feature.body}</p>
            </li>
          ))}
        </ul>
        <p className={styles.more}>
          <Link href="/pricing">See both plans</Link>
        </p>
      </section>

      <section className={styles.section} aria-labelledby="in-the-open">
        <h2 id="in-the-open">Built in the open</h2>
        <p className={styles.prose}>
          All of it is on GitHub under the MIT licence: the app, the functions behind it, and this
          site. The decisions that shaped it are written down next to the code, each with what it
          cost.
        </p>
        <p className={styles.prose}>
          How well the search and the answers work is measured, and the figures are public: evals in
          Python grade them on made-up files in English, Spanish and Russian.
        </p>
        <p className={styles.prose}>
          <a href={`${REPOSITORY_URL}/tree/main/docs/decisions`}>Read the decisions</a>
          {' · '}
          <a href={`${REPOSITORY_URL}/tree/main/evals`}>Read the evals</a>
        </p>
      </section>
    </>
  );
}
