import { describe, expect, it } from 'vitest';
import { centerSquare } from './avatar-image';

describe('centerSquare', () => {
  it('keeps a square image whole', () => {
    expect(centerSquare(300, 300)).toEqual({ sx: 0, sy: 0, side: 300 });
  });

  it('crops the sides of a landscape image', () => {
    expect(centerSquare(400, 200)).toEqual({ sx: 100, sy: 0, side: 200 });
  });

  it('crops the top and bottom of a portrait image', () => {
    expect(centerSquare(200, 501)).toEqual({ sx: 0, sy: 151, side: 200 });
  });
});
