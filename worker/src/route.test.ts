import { describe, expect, it } from 'vitest';
import { route } from './route';

describe('route', () => {
  it('family, quack and group paths', () => {
    expect(route('/v1/family/anchor-mango-puffin-27')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: '' });
    expect(route('/v1/family/anchor-mango-puffin-27/quack')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: 'quack' });
    expect(route('/v1/group/anchor-mango-puffin-27/chat')).toEqual({ kind: 'group', code: 'anchor-mango-puffin-27', action: 'chat' });
  });

  it('Quack! rooms: the family list and one room', () => {
    expect(route('/v1/family/anchor-mango-puffin-27/rooms')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: 'rooms' });
    expect(route('/v1/family/anchor-mango-puffin-27/room/duck42')).toEqual({ kind: 'room', code: 'anchor-mango-puffin-27', action: '', room: 'duck42' });
    expect(route('/v1/family/anchor-mango-puffin-27/room/DUCK42')).toEqual({ kind: 'room', code: 'anchor-mango-puffin-27', action: '', room: 'duck42' });
    expect(route('/v1/family/anchor-mango-puffin-27/room/duck4')).toBeNull();
    expect(route('/v1/family/anchor-mango-puffin-27/room/')).toBeNull();
    expect(route('/v1/group/anchor-mango-puffin-27/room/duck42')).toBeNull();
  });

  it('two-player tables: the family list and one table', () => {
    expect(route('/v1/family/anchor-mango-puffin-27/tables')).toEqual({ kind: 'family', code: 'anchor-mango-puffin-27', action: 'tables' });
    expect(route('/v1/family/anchor-mango-puffin-27/table/DUCK42')).toEqual({ kind: 'table', code: 'anchor-mango-puffin-27', action: '', room: 'duck42' });
    expect(route('/v1/family/anchor-mango-puffin-27/table/nope')).toBeNull();
  });

  it('rejects unknown paths', () => {
    expect(route('/v1/family/anchor-mango-puffin-27/chat')).toBeNull();
    expect(route('/v1/group/anchor-mango-puffin-27/quack')).toBeNull();
    expect(route('/v2/family/x')).toBeNull();
  });
});
