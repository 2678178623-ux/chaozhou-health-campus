// Keep the build's unreferenced reference photos and private screenshots off the host.
export const photos = [
  'admin-aerial', 'aerial', 'campus-topdown', 'canteen-1-aerial', 'canteen-2-aerial',
  'courts', 'dormitory', 'gate-aerial', 'grandstand-aerial', 'gym-aerial',
  'hill-path-real', 'library-forecourt-real', 'living-aerial', 'main-gate-real',
  'plan-current', 'ridgeline', 'teaching', 'training-center-real',
  ...Array.from({ length: 6 }, (_, i) => 'training-' + (i + 1) + '-aerial'),
].map(name => 'media/' + name + '.webp');
photos.push('media/school-logo.png');
photos.push(...['sigma-kimi', 'gaotaiming', 'xiaodaidai', 'jiaozi', 'naiwa', 'doubao'].map(name => 'media/mascot-' + name + '.webp'));
