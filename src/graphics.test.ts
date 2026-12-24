import { describe, it, expect } from 'vitest';
import { generateDynamicHero } from '@/graphics';

describe('generateDynamicHero', () => {
  it('escapes the description, as a raw & or < makes the SVG invalid', () => {
    const url = generateDynamicHero('lovelace-radar-card', 'Cards & badges <3');
    const svg = atob(url.split(',')[1]);

    expect(svg).toContain('Cards &amp; badges &lt;3');
  });
});
