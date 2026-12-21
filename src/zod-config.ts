import * as z from 'zod/mini';

/* No compiling. The full API of zod 4 builds a faster parser for an object
   schema with `new Function`, and first asks whether it may by calling
   `Function('')`. The content policy refuses both (vercel.json has no
   'unsafe-eval'), so every page load drew refusals that were not the app's to
   fix, and observability/csp-violations.ts would report them as if they were.
   Zod Mini, which the app uses, never compiles: this holds for the day the
   full API comes back into the app, which the bundle budget refuses too.

   zod asks once, at the first parse, and keeps the answer, so this has to run
   before env.ts parses as it is imported, and env.ts imports it. Being the
   first import of main.tsx was not enough: the build put env.ts in a chunk
   that runs before main.tsx's own code, and the probe went on.

   English, because Zod Mini brings no messages of its own: without a locale
   every refusal reads "Invalid input". The full API sets this one itself.
   The app uses Mini because the full API cannot be tree-shaken, and env.ts
   puts it in the first load: 14.8 kB gzip on 2026-12-15, with the schemas in
   schemas/file.schema.ts. One import of 'zod' in the app brings it back. */
z.config({ jitless: true, ...z.locales.en() });
