// Where the tutorial tool keeps its output (videos, subtitles, thumbnails, narration cache, manifest). Ignored by Git.
import path from 'node:path';

export const OUTPUT_DIR = path.resolve(import.meta.dirname, '../output');
