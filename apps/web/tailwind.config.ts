import type { Config } from 'tailwindcss';
import { canteenTailwindPreset } from '@gla-canteen/shared/design/tokens';

const config: Config = {
  presets: [canteenTailwindPreset as unknown as Config],
};

export default config;
