import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const generator = process.env.CAMPUS_IMAGE_GENERATOR_SCRIPT;
if (!generator) {
  console.error('Set CAMPUS_IMAGE_GENERATOR_SCRIPT to the local image-generation script path before running this helper.');
  process.exit(2);
}
const root = process.cwd();
const reference = resolve(root, 'reference/sprint-video-characters.png');
const naiwa = resolve(root, 'reference/sprint-naiwa-reference.png');
const prompt = `Use both supplied images as character references. Create exactly six full-body, compact 3D cartoon runners in the same left-to-right order and with the distinctive head shapes and facial details from the campus lineup. Remove every matching school uniform, school jacket, logo and identical outfit. The first character is a pale, bald, pointed-ear stern man. The second has a pale angular face and long dark hair. The third is a pink pig-faced character with small ears. The fourth is a round pale character with simple round glasses. The fifth must match the separate yellow mascot reference closely: smooth golden-yellow bean-shaped body, no clothing, cream oval belly, very large bright green eyes with black pupils, tiny horizontal smile, dark brown hands and feet. The sixth must match the Doubao reference as a friendly girl with a short dark bob haircut, large brown eyes, pink cheeks, black long-sleeve outfit and a red scarf. Give the first, second, third and fourth distinct bare mascot bodies in colors and shapes matching their faces. Keep Doubao's black outfit and red scarf, and keep the yellow mascot unclothed with no visor or hat. Make each character short and broad with slightly oversized heads and simple rounded arms. Full body, front-facing, feet visible, evenly spaced. Plain neutral gray studio background and soft floor shadows. Preserve character identity and proportions from the references while cleaning image noise and removing all background scenery, labels, typography and interface elements. No extra characters, no school uniform logos, no text, no props.`;
const args = [
  generator, '--model', 'gpt-image-2', '--edit', '--image', reference, '--image', naiwa, '--prompt', prompt,
  '--aspect', '16:9', '--resolution', '1K', '--quality', 'high',
  '--output-dir', resolve(root, 'reference'), '--json',
];
const result = spawnSync(process.execPath, args, { stdio: 'inherit', windowsHide: true });
process.exit(result.status ?? 1);
