import devx from '@scottnath/devx';

/**
 * ☑️ commits (the daily vote-data updates) release a patch. devx's preset
 * does not list ☑️, so it is appended here. Both shortcodes are listed:
 * `:ballot_box_with_check:` is the one gitmoji and GitHub write for ☑️, and
 * `:ballot_box:` is what @votedforus/common listed.
 */
const SITE_PATCH_EMOJIS = [':ballot_box:', ':ballot_box_with_check:'];

/** @type {import('semantic-release').GlobalConfig} */
export default {
  ...devx,
  plugins: devx.plugins.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== 'semantic-release-gitmoji') return plugin;
    const [name, options] = plugin;
    const { releaseRules } = options;
    return [
      name,
      {
        ...options,
        releaseRules: {
          ...releaseRules,
          patch: [...releaseRules.patch, ...SITE_PATCH_EMOJIS],
        },
      },
    ];
  }),
};
