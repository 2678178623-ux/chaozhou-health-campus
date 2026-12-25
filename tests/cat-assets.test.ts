import { describe, expect, it } from 'vitest';
import { providedCatAssetIds } from '../src/cat-assets';

describe('user-supplied campus cat models',()=>{
  it('bundles the named GLB replacements and leaves other cats on their authored models',()=>{
    expect([...providedCatAssetIds].sort()).toEqual(['dai-dai','han-jun','huang-wei-bai','xiao-ju','xiao-song-shu']);
  });
});
