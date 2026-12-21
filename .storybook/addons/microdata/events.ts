/** What the panel and the story's page say to each other. */
export const ADDON_ID = 'votedforus/microdata';
export const PANEL_ID = `${ADDON_ID}/panel`;

/** Story page → panel: it has loaded, and has forgotten any earlier WATCH. */
export const READY = `${ADDON_ID}/ready`;
/** Panel → story page: send the story's HTML now and on every change. Payload: boolean. */
export const WATCH = `${ADDON_ID}/watch`;
/** Story page → panel. Payload: {@link StoryHtml}. */
export const HTML = `${ADDON_ID}/html`;
/** Panel → story page: outline these items. Payload: their positions; none clears it. */
export const LOCATE = `${ADDON_ID}/locate`;

export type StoryHtml = { html: string; url: string };
