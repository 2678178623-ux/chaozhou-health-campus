import argparse
from pathlib import Path
import subprocess
import imageio_ffmpeg
from PIL import Image

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description='Extract local character reference images from supplied files.')
parser.add_argument('--video', type=Path, default=root / 'reference/incoming/sprint-characters.mp4')
parser.add_argument('--naiwa-image', type=Path, default=root / 'reference/incoming/sprint-naiwa.jpg')
args = parser.parse_args()
output = root / 'reference' / 'sprint-video-characters.png'
output.parent.mkdir(parents=True, exist_ok=True)
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
subprocess.run([
    ffmpeg, '-y', '-ss', '1.1', '-i', str(args.video), '-frames:v', '1',
    '-vf', 'crop=576:340:0:360,scale=1152:680:flags=lanczos', str(output),
], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
print(output)

with Image.open(args.naiwa_image) as image:
    width, height = image.size
    crop = image.crop((int(width * .13), int(height * .18), int(width * .87), int(height * .97)))
    naiwas_output = output.with_name('sprint-naiwa-reference.png')
    crop.save(naiwas_output)
print(naiwas_output)
