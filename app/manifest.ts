import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'WachtWijzer',
    short_name: 'WachtWijzer',
    description: 'Slimme Efteling wachttijden & statistieken',
    start_url: '/',
    display: 'standalone',
    background_color: '#022C22',
    theme_color: '#022C22',
    icons: [
      {
        src: '/logo.jpeg',
        sizes: '512x512',
        type: 'image/jpeg',
      },
    ],
  };
}