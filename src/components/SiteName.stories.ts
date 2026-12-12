import preview from '../../.storybook/preview';
import { expect } from 'storybook/test';
import SiteName from './SiteName.astro';

/** VOTEDFOR★US with a decorative star, at the size and colour asked for. */
async function expectWordmark(root: HTMLElement, size = 'header', variant = 'colour') {
  const mark = root.querySelector<HTMLElement>('.sitename');
  await expect(mark?.textContent).toBe('VOTEDFOR★US');
  await expect(mark?.querySelector('.sitename-star')).toHaveAttribute('aria-hidden', 'true');
  await expect(mark).toHaveClass(`is-${size}`, `is-${variant}`);
  // The chrome lockup and the standalone mark are different steps of the scale.
  const px = parseFloat(getComputedStyle(mark!).fontSize);
  await expect(size === 'hero' ? px > 30 : px < 30).toBe(true);
}

const meta = preview.meta({
  title: 'Identity/SiteName',
  component: SiteName,
  parameters: { layout: 'centered' },
  argTypes: {
    size: { control: 'inline-radio', options: ['header', 'hero'] },
    variant: { control: 'inline-radio', options: ['colour', 'mono'] },
  },
});

/** 21px in site chrome — the header lockup. */
export const HeaderColour = meta.story({
  args: { size: 'header', variant: 'colour' },
  play: async ({ canvasElement, args }) => expectWordmark(canvasElement, args.size as string, args.variant as string),
});

/** 44px as a standalone mark. */
export const HeroColour = meta.story({
  args: { size: 'hero', variant: 'colour' },
  play: async ({ canvasElement, args }) => expectWordmark(canvasElement, args.size as string, args.variant as string),
});

/** The single-colour treatment at chrome size. */
export const HeaderMono = meta.story({
  args: { size: 'header', variant: 'mono' },
  play: async ({ canvasElement, args }) => expectWordmark(canvasElement, args.size as string, args.variant as string),
});

export const HeroMono = meta.story({
  args: { size: 'hero', variant: 'mono' },
  play: async ({ canvasElement, args }) => expectWordmark(canvasElement, args.size as string, args.variant as string),
});
