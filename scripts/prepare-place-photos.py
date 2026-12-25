from pathlib import Path
import argparse
import hashlib, json, shutil
from PIL import Image
root=Path.cwd()
parser=argparse.ArgumentParser(description='Generate compact photo crops from local source files.')
parser.add_argument('--plan',type=Path,default=root/'reference/incoming/plan.jpg')
args=parser.parse_args()
source=root/'reference/originals/2cbb08be2bdef5e1230377b2ce9f82be0be01bd8e6682a2bebaebe67f3391504.jpg'
plan=args.plan
plan_out=root/'reference/plan-20261113-original.jpg'
if not plan_out.exists(): shutil.copyfile(plan,plan_out)
entries=[]
def crop(name, path, rect, scale=1):
 im=Image.open(path)
 box=tuple(round(v*scale) for v in rect)
 im=im.crop(box)
 im.thumbnail((1200,900),Image.Resampling.LANCZOS)
 out=root/'public/media'/f'{name}.webp'
 im.save(out,'WEBP',quality=87)
 entries.append({'output':str(out.relative_to(root)).replace('\\','/'),'source':str(Path(path).relative_to(root)).replace('\\','/'),'cropPixels':box,'width':im.width,'height':im.height,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()})
s=8064/1400
crop('living-aerial',source,(435,60,855,495),s)
crop('canteen-1-aerial',source,(385,410,580,550),s)
crop('training-2-aerial',source,(530,700,755,900),s)
crop('training-3-aerial',source,(670,820,905,1040),s)
crop('training-4-aerial',source,(875,705,1120,905),s)
crop('training-6-aerial',source,(810,390,1015,525),s)
crop('training-1-aerial',root/'reference/aerials/frames/aerial-08-95.jpg',(0,0,640,300))
crop('admin-aerial',root/'reference/aerials/frames/aerial-01-50.jpg',(1190,135,1600,640))
crop('canteen-2-aerial',root/'reference/aerials/frames/aerial-01-50.jpg',(960,100,1395,465))
crop('gym-aerial',root/'reference/aerials/frames/aerial-09-75.jpg',(735,20,1175,265))
crop('grandstand-aerial',root/'reference/aerials/frames/aerial-06-50.jpg',(0,125,1600,775))
gate=root/'reference/originals/755f5949f7989b8f8194e974f60e90994f538e9beab64dc7127a6790ad2481f1.jpg'
crop('training-center-real',gate,(550,260,1840,1045))
manifest={'plan':{'source':str(plan),'preserved':str(plan_out.relative_to(root)).replace('\\','/'),'sha256':hashlib.sha256(plan_out.read_bytes()).hexdigest(),'legendPolicy':'Use readable official labels and numbers. Legend 36 is obscured; no name invented.'},'derivatives':entries,'identification':'Training 1, training 5, administration, second canteen, dormitory 4 and training center have readable labels. Other crops match the visible area against the campus plan; unverified dormitory numbers use a group aerial and are described as such.'}
(root/'reference/place-photo-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(f'Archived plan and generated {len(entries)} photographs.')
