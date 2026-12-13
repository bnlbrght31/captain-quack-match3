import { describe, expect, it } from 'vitest';
import { route } from './route';

describe('route', () => {
  it('family, quack and group paths', () => {
    expect(route('/v1/family/anchor-mango-puffin-27')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: '' });
    expect(route('/v1/family/anchor-mango-puffin-27/quack')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: 'quack' });
    expect(route('/v1/group/anchor-mango-puffin-27/chat')).toEqual({ kind: 'group', code: 'anchor-mango-puffin-27', action: 'chat' });
  });

  it('rejects unknown paths', () => {
    expect(route('/v1/family/anchor-mango-puffin-27/chat')).toBeNull();
    expect(route('/v1/group/anchor-mango-puffin-27/quack')).toBeNull();
    expect(route('/v2/family/x')).toBeNull();
  });
});
