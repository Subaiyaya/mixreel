import type { Art } from './stage';
import mouth from '../assets/mouth.webp?url';
import vinyl from '../assets/vinyl.webp?url';
import news from '../assets/news.webp?url';
import grain from '../assets/grain.png?url';

export async function loadArt(): Promise<Art> {
  const load = async (url: string) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    return createImageBitmap(img);
  };
  const [m, v, n, g] = await Promise.all([mouth, vinyl, news, grain].map(load));
  return { mouth: m, vinyl: v, news: n, grain: g };
}
