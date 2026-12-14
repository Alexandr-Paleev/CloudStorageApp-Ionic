'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './demo.module.css';

/**
 * A recording that shows its poster and one button until it is played.
 *
 * The browser's own controls, drawn over a poster before it plays, are a
 * black bar across the answer the poster is there to show; they come with
 * the playing. Without JavaScript the button is a link to the file, which
 * the browser plays on a page of its own.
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
  const [playing, setPlaying] = useState(false);

  /* The button goes once it is pressed, and the focus would go with it, to
     the top of the page: a keyboard is left on the player and its controls. */
  useEffect(() => {
    if (playing) video.current?.focus();
  }, [playing]);

  return (
    <div className={styles.player}>
      <video
        ref={video}
        src={src}
        poster={poster}
        width={width}
        height={height}
        controls={playing}
        aria-label="The demo, recorded on production"
        muted
        playsInline
        preload="none"
      />
      {!playing && (
        <a
          className={styles.play}
          href={src}
          onClick={(event) => {
            event.preventDefault();
            setPlaying(true);
            /* Refused or not, the controls are there now to start it by hand. */
            video.current?.play().catch(() => undefined);
          }}
        >
          <span className={styles.playLabel}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 2.5v11l9.5-5.5z" fill="currentColor" />
            </svg>
            Play the demo · {length}
          </span>
        </a>
      )}
    </div>
  );
}
