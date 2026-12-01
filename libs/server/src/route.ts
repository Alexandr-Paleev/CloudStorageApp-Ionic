import type { VercelRequest } from './vercel';

/**
 * What every function reads off a request before it does anything: which of
 * its actions was asked for, and the fields of its body.
 *
 * Both were read differently in each function. One looked its action up in a
 * plain object, where `constructor` and `toString` are found too: asked for
 * `/api/r2/constructor`, it called `Object` and never answered. And every
 * body was destructured as it came, so a POST with no JSON, which Vercel hands
 * over as `undefined`, was a TypeError and a 500 reported as a failure, where
 * the answer is 400.
 */

/** The `[action]` segment of a dynamic route, as Vercel hands it over. */
export function actionOf(req: VercelRequest): string | undefined {
  const action = req.query.action;
  return Array.isArray(action) ? action[0] : action;
}

/**
 * The handler of an action, or undefined for a name that is none of them.
 * Own keys only: `toString` is on every object, and is not an action. Not
 * Object.hasOwn, which the library Vercel builds against does not have.
 */
export function pickAction<T>(actions: Record<string, T>, name: string | undefined): T | undefined {
  return name !== undefined && Object.prototype.hasOwnProperty.call(actions, name)
    ? actions[name]
    : undefined;
}

/**
 * The request's body as an object of fields, or none: no body, a body that is
 * not JSON, and a JSON value that is not an object all have no fields, and are
 * refused field by field as a request without them is.
 */
export function bodyOf(req: VercelRequest): Record<string, unknown> {
  const body = req.body;
  return body !== null && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

/**
 * Whether Postgres refused a value as invalid for its column's type (22P02):
 * an id that is not a uuid. The caller's mistake, and no such row, which came
 * back as a 500 and a failure in Sentry.
 */
export function isMalformedValue(error: { code?: string } | null | undefined): boolean {
  return error?.code === '22P02';
}
