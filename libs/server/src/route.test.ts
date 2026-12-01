import { describe, it, expect } from 'vitest';
import { mockRequest } from './test-utils';
import { actionOf, bodyOf, isMalformedValue, pickAction } from './route';

describe('actionOf', () => {
  it('reads the segment, and the first of a repeated one', () => {
    expect(actionOf(mockRequest({ query: { action: 'sign' } }))).toBe('sign');
    expect(actionOf(mockRequest({ query: { action: ['sign', 'delete'] } }))).toBe('sign');
    expect(actionOf(mockRequest({ query: {} }))).toBeUndefined();
  });
});

describe('pickAction', () => {
  const actions = { sign: 'the sign action', delete: 'the delete action' };

  it('finds an action by its name', () => {
    expect(pickAction(actions, 'sign')).toBe('the sign action');
  });

  it.each(['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf', '', undefined])(
    'finds nothing for %j',
    (name) => {
      expect(pickAction(actions, name)).toBeUndefined();
    }
  );
});

describe('bodyOf', () => {
  it('is the body when it is an object', () => {
    expect(bodyOf(mockRequest({ body: { key: 'a' } }))).toEqual({ key: 'a' });
  });

  it.each([undefined, null, 'text', 42, ['an', 'array']])('is no fields for %j', (body) => {
    expect(bodyOf(mockRequest({ body }))).toEqual({});
  });
});

describe('isMalformedValue', () => {
  it("is Postgres' refusal of a value for its column's type", () => {
    expect(isMalformedValue({ code: '22P02' })).toBe(true);
    expect(isMalformedValue({ code: '23503' })).toBe(false);
    expect(isMalformedValue(null)).toBe(false);
  });
});
