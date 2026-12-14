'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './demo.module.css';

/**
 * A recording that shows its poster and one button until it is played, and
 * the button again once it has ended, to watch it again.
 *
 * The browser's own controls, drawn over a poster before it plays, are a
 * black bar across the answer the poster is there to show; they come with
 * the playing, and go at the end, where the last frame is that answer.
 * Without JavaScript the button is a link to the file, which the browser
 * plays on a page of its own.
 */
export function DemoVideo({
  src,
  poster,
  width,
  height,
  length,
}: {
  src: string;
  poster: string;
  width: number;
  height: number;
  length: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const button = useRef<HTMLAnchorElement>(null);
  const [stage, setStage] = useState<'poster' | 'playing' | 'ended'>('poster');

  /* The button goes once it is pressed, and the focus would go with it, to
     the top of the page: a keyboard is left on the player and its controls.
     At the end the controls go, and the keyboard is given the button back,
     unless it has moved on meanwhile. */
  useEffect(() => {
    if (stage === 'playing') video.current?.focus();
    const left = document.activeElement;
    if (stage === 'ended' && (left === document.body || left === video.current)) {
      button.current?.focus();
    }
  }, [stage]);

  return (
    <div className={styles.player}>
      <video
        ref={video}
        src={src}
        poster={poster}
        width={width}
        height={height}
        controls={stage === 'playing'}
        aria-label="The demo, recorded on production"
        muted
        playsInline
        preload="none"
        onEnded={() => setStage('ended')}
      />
      {stage !== 'playing' && (
        <a
          ref={button}
          className={styles.play}
          href={src}
          onClick={(event) => {
            event.preventDefault();
            setStage('playing');
            /* Refused or not, the controls are there now to start it by hand.
               After the end, play() starts it from the beginning. */
            video.current?.play().catch(() => undefined);
          }}
        >
          <span className={styles.playLabel}>
            {stage === 'ended' ? (
              /* An arrow that comes round: it starts again from the beginning. */
              <svg
                viewBox="0 0 16 16"
                width="16"
                height="16"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2.8 8a5.2 5.2 0 1 0 1.5-3.7" />
                <path d="M2.6 2.3v2.8h2.8" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 2.5v11l9.5-5.5z" fill="currentColor" />
              </svg>
            )}
            {stage === 'ended' ? 'Watch again' : 'Play the demo'} · {length}
          </span>
        </a>
      )}
    </div>
  );
}
