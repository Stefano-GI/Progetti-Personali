module.exports = function (api) {
  api.cache(true);

  return {
    presets: ['babel-preset-expo'],

    plugins: [
      [
        'module-resolver',
        {
          root: ['./src'],
          extensions: [
            '.ios.ts',
            '.android.ts',
            '.ts',
            '.ios.tsx',
            '.android.tsx',
            '.tsx',
            '.jsx',
            '.js',
            '.json',
          ],
          alias: {
            // Alias principali – tutti puntano a cartelle sotto src/
            '@': './src',
            '@components': './src/components',
            '@screens': './src/screens',
            '@navigation': './src/navigation',
            '@hooks': './src/hooks',
            '@store': './src/store',
            '@services': './src/services',
            '@utils': './src/utils',
            '@features': './src/features',
            '@types': './src/types',
            '@theme': './src/theme',
            '@assets': './src/assets',
            '@data': './src/data',

            // Opzionale: se hai bisogno di alias più specifici
            // '@store/auth': './src/store/auth',
          },
        },
      ],

      // Plugin reanimated DEVE essere l'ultimo
      'react-native-reanimated/plugin',
    ],
  };
};