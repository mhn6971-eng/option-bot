const baseUrl = (process.env.EXPO_BASE_URL || '').replace(/\/$/, '');
module.exports = {
  name: 'ربات آپشن',
  slug: 'option-bot',
  version: '1.0.0',
  platforms: ['web'],
  icon: './public/icons/icon-512.png',
  web: { output: 'static', bundler: 'metro' },
  scheme: 'optionbot',
  plugins: ['expo-router'],
  experiments: { typedRoutes: true, ...(baseUrl ? { baseUrl } : {}) },
};
