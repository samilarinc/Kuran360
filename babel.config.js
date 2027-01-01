module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Unit tests replace the whole icon package with a stub
    plugins: process.env.NODE_ENV === 'test' ? [] : ['./scripts/babel/lucide_icons'],
  };
};
