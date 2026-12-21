/** Tells Storybook the addon's two halves: the panel, and the part in the story's page. */
import { fileURLToPath } from 'node:url';

const file = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export const managerEntries = (entries: string[] = []) => [...entries, file('./manager.tsx')];
export const previewAnnotations = (entries: string[] = []) => [...entries, file('./preview.ts')];
