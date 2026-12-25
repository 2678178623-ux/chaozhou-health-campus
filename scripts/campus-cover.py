"""Render the winter campus covers from the local WebGL export."""
from pathlib import Path
import math,random
from PIL import Image, ImageDraw, ImageFont, ImageChops, ImageFilter, ImageOps
import numpy as np

root=Path(__file__).resolve().parents[1]
art=root/'artifacts'/'qr-art'
out=root/'out'/'云上校园-体验封面'
out.mkdir(exist_ok=True,parents=True)
screen=ImageChops.screen
L=Image.Resampling.LANCZOS
def rgb(a): return Image.fromarray(np.clip(a,0,255).astype('uint8'))
def font(n,size,bold=0):
    path=Path('C:/Windows/Fonts')/n
    f=ImageFont.truetype(str(path),size)
    if bold:f.set_variation_by_axes([bold])
    return f
def color(s):return tuple(bytes.fromhex(s))
def spaced(d,center,y,s,face,gap,ink):
    widths=[face.getlength(c) for c in s]
    x=center-(sum(widths)+gap*(len(s)-1))/2
    for w,c in zip(widths,s):
        d.text((round(x),y),c,ink,font=face,anchor='lm')
        x+=w+gap

def glow(img,x,y,r,c,aspect=1):
    left=max(0,int(x-2.9*r));right=min(img.width,int(x+2.9*r)+1)
    top=max(0,int(y-2.9*r*aspect));bottom=min(img.height,int(y+2.9*r*aspect)+1)
    if right<=left or bottom<=top:return
    a=np.exp(-(((np.arange(left,right)-x)/r)**2+((np.arange(top,bottom)[:,None]-y)/(r*aspect))**2))
    place=img.crop((left,top,right,bottom))
    img.paste(screen(place,rgb(a[:,:,None]*c)),(left,top))

def landscape(w,h,tall):
    scene=Image.open(root/'artifacts/renders/snow-night.jpg').convert('RGB')
    rw=2560
    if tall: scene=scene.crop(((rw-w)//2,0,(rw+w)//2,1440))
    origin=h-1440 if tall else 496
    scene=scene.crop((0,0,w,h-origin))
    px=np.array(scene).astype('float32')
    m=px[:,:,0]*.28+px[:,:,1]*.61+px[:,:,2]*.11
    grade=np.stack([np.interp(px[:,:,k],[0,32,70,125,190,255],v) for k,v in enumerate(
        ([4,18,63,144,231,255],[12,34,87,148,204,254],[32,63,121,174,222,255]))],axis=2)
    lamps=rgb((np.clip((m-141)*2.4,0,210)[:,:,None]) * np.array([1.,.61,.24]))
    scene=rgb(grade)
    for radius,strength in [(7,.48),(34,.58),(112,.27)]:
        bloom=lamps.filter(ImageFilter.GaussianBlur(radius))
        scene=screen(scene,bloom.point(lambda i:i*strength))
    skyheight=origin+300
    y,x=np.mgrid[0:skyheight,0:w].astype('float32')
    u=x/w; v=y/(origin+180.)
    # Cool alpine blue, reflected pale gold where the light trail meets the hills.
    v=v+.025*np.sin(7*u+v*5)
    sky=np.stack([np.interp(v,[0,.36,.72,.92,1.09,1.3],s) for s in (
        [4,8,15,39,94,28],[18,42,74,117,142,48],[50,89,135,174,194,82])],axis=2)
    rx=np.random.default_rng(1222)
    mist=np.zeros_like(u)
    for i in [4,8,16,32,64,128,256]:
        cloud=Image.fromarray(rx.standard_normal((i,i)).astype('float32')).resize((w,skyheight),Image.Resampling.BICUBIC)
        mist+=np.array(cloud)*(.55/(i/4)**.63)
    offset=.79-.26*np.cos((u+.52)*5.3)
    ribbon=np.exp(-((v-offset-.027*mist)/.27)**2)
    sky+=(ribbon * (1+.26*mist))[:,:,None]*[0,23,19]
    sky+=((v**1.5 if v.min()>=0 else np.maximum(v,0)**1.5)*mist*8)[:,:,None]
    sky+=np.exp(-(((u-.26)/.37)**2+((v-1)/.16)**2))[:,:,None]*[75,27,4]
    bg=Image.new('RGB',(w,h));bg.paste(rgb(sky))
    mask=np.ones((scene.height,w),np.float32)
    s=np.arange(295)[:,None]
    upper=1-np.clip((px[:295,:,2]-63)/20,0,1)
    mask[:295,:]=np.maximum(upper*np.clip((s-90)/40,0,1),np.clip((s-164)/100,0,1))
    bg.paste(scene,(0,origin),rgb(mask*255).filter(ImageFilter.GaussianBlur(2.6)))
    glow(bg,.23*w,origin+183,410,(75,41,22),.32)
    glow(bg,.49*w,origin+635,230,(30,19,6),.5)
    for q in [.315,.685]:
        gx=.5*w+(q-.5)*rw
        glow(bg,gx,origin+752,70,(129,63,10))
    gradient=np.interp(np.arange(h)/h,[0,.67,.86,.95,1],[0,0,12,136 if tall else 40,168 if tall else 60])
    bg=Image.composite(Image.new('RGB',bg.size,(3,15,36)),bg,rgb(gradient[:,None]).resize(bg.size))
    return bg

def sparkle(draw,x,y,r,tint):
    draw.polygon([(x,y-r*1.3),(x+r*.13,y-r*.16),(x+r,y),(x+r*.13,y+r*.16),
                  (x,y+r*1.3),(x-r*.13,y+r*.16),(x-r,y),(x-r*.13,y-r*.16)],tint)

def snowfall(canvas,tall):
    w,h=canvas.size
    ran=random.Random(6657)
    for count,r,blur,bright in [(860,2.6,.7,158),(123,4,1.3,186),(30,10,5,163),(10,29,14,108)]:
        layer=Image.new('RGB',(w,h))
        d=ImageDraw.Draw(layer)
        for i in range(count):
            x,y=ran.random()*w,ran.random()*h
            if y>h*.45 and r<4:continue
            radius=r*ran.uniform(.27,1)
            light=ran.uniform(.26,1)*bright
            if .2<x/w<.8 and y<h*.40: light*=.6
            d.ellipse((x-radius,y-radius,x+radius,y+radius),fill=(int(.83*light),int(.91*light),int(light)))
        canvas=screen(canvas,layer.filter(ImageFilter.GaussianBlur(blur)))
    return canvas

def plane_trail(canvas,tall):
    w,h=canvas.size
    # Warm foil folded plane and a ribbon of fine light.
    if tall:
        P=[(-30,937),(256,536),(1268,960),(1434,293)]
        scale=.78
    else:
        P=[(205,685),(709,291),(1680,796),(1960,221)]
        scale=.87
    rng=random.Random(3459)
    line=Image.new('RGB',(w,h))
    d=ImageDraw.Draw(line)
    def spot(t):
        f=1-t
        return tuple(f**3*a+3*t*f**2*b+3*t*t*f*c+t**3*z for a,b,c,z in zip(*P))
    for i in range(3):
        pts=[]
        for j in range(800):
            t=j/800
            x,y=spot(t)
            y+=(i-1)*(1-t)*31*math.sin(t*6-.65)
            pts.append((x,y))
        d.line(pts,[(105,62,41),(252,204,121),(170,102,52)][i],3 if i==1 else 1)
    for i in range(1320):
        t=rng.random()
        x,y=spot(t)
        amp=rng.random()**3*50+3
        x+=rng.gauss(0,amp*.68)
        y+=rng.gauss(0,amp)
        c=rng.random()**2
        light=round(65+c*190)
        radius=.45+rng.random()**5*2
        d.ellipse((x-radius,y-radius,x+radius,y+radius),(light,int(.7*light),int(.36*light)))
    for t in [.085,.26,.78,.935]:
        x,y=spot(t)
        glow(canvas,x,y,52,(83,46,12))
        sparkle(d,x,y,13 if t!=.78 else 19,(255,244,193))
    for bl in [5,16]:
        canvas=screen(canvas,line.filter(ImageFilter.GaussianBlur(bl)))
    canvas=screen(canvas,line)
    x,y=P[-1]
    glow(canvas,x+9,y-42,104,(62,43,19))
    d=ImageDraw.Draw(canvas)
    def poly(points,fill):
        d.polygon([(x+a*scale,y+b*scale) for a,b in points],color(fill))
    nose=(126,-157)
    poly([(-99,-45),nose,(3,-4)],'ffebaf')
    poly([(3,-4),nose,(5,50)],'bd6922')
    poly([(5,50),(28,5),nose],'ffc34b')
    poly([(14,0),nose,(117,45)],'ffcc54')
    poly([(14,0),nose,(68,24)],'ffdc79')
    poly([(-99,-45),nose,(0,-31)],'fff9df')
    return canvas

def lettering(canvas,tall):
    w,h=canvas.size
    cy=481 if tall else 324
    # Each brush glyph has its own baseline and rotation.
    mask=Image.new('L',(w,h))
    sizes=[334,279,309,274] if tall else [285,243,274,246]
    centers=[(303,35),(633,7),(942,-22),(1256,-63)] if tall else [(855,22),(1142,9),(1425,-11),(1706,-42)]
    for ch,(px,dy),sz,degrees in zip('漫游潮卫',centers,sizes,[5,2,4,2]):
        frame=Image.new('L',(630,630))
        brush=font('STXINGKA.TTF',534)
        ImageDraw.Draw(frame).text((315,315),ch,fill=255,font=brush,anchor='mm',stroke_width=1)
        frame=frame.crop(frame.getbbox()).rotate(degrees,expand=True,resample=Image.Resampling.BICUBIC)
        glyph=frame.resize((sz,int(sz*(1.02 if ch!='卫' else .91))),L)
        x=int(px-glyph.width*.5);y=int(cy+dy-glyph.height*.5)
        mask.paste(ImageChops.lighter(mask.crop((x,y,x+glyph.width,y+glyph.height)),glyph),(x,y))
    shadow=mask.filter(ImageFilter.GaussianBlur(15)).point(lambda v:v*.6)
    canvas.paste((2,23,50),(0,12,w,h+12),shadow)
    ink=np.stack([np.interp(np.arange(h),[cy-145,cy+140],s) for s in [(255,237),(253,250),(236,255)]],axis=1)
    canvas.paste(rgb(ink[:,None,:]).resize((w,h)),mask=mask)
    d=ImageDraw.Draw(canvas)
    logo_size=92 if tall else 83
    iy=130 if tall else 102
    tag_size=44 if tall else 40
    tag='广东潮州卫生健康职业学院'
    gap=6 if tall else 4
    mark_left=int((w-(logo_size+22+len(tag)*(tag_size+gap)-gap))/2)
    logo=Image.open(root/'public/media/school-logo.png').resize((logo_size,logo_size),L)
    round_mask=Image.new('L',(logo_size*3,logo_size*3))
    ImageDraw.Draw(round_mask).ellipse((0,0,logo_size*3-1,logo_size*3-1),255)
    d.ellipse((mark_left-2,iy-logo_size//2-2,mark_left+logo_size+1,iy+logo_size//2+1),fill='white')
    canvas.paste(logo,(mark_left,iy-logo_size//2),round_mask.resize(logo.size,L))
    spaced(d,(mark_left+logo_size+22+w-mark_left)/2,iy-5,tag,font('NotoSerifSC-VF.ttf',tag_size,680),gap,(242,248,255))
    ty=844 if tall else 594
    f=font('NotoSansSC-VF.ttf',43 if tall else 38,520)
    spaced(d,w*.5,ty-5,'三维校园互动沙盘',f,16 if tall else 14,(255,244,211))
    for side in [-1,1]:
        dx=256 if tall else 230
        x1=w*.5+dx*side
        x2=x1+(100 if tall else 78)*side
        d.line([x1,ty,x2,ty],fill=(245,212,155),width=2)
        sparkle(d,x2,ty,9,(255,226,161))
    if tall:
        glow(canvas,.5*w,h-95,470,(6,16,28),.23)
        spaced(d,w*.5,h-92,'向上   向善   从严   从实',font('NotoSerifSC-VF.ttf',36,630),9,(255,245,216))
    return canvas

def cover(tall):
    w,h=(1620,2160) if tall else (2560,1440)
    scene=landscape(w,h,tall)
    scene=snowfall(scene,tall)
    scene=plane_trail(scene,tall)
    scene=lettering(scene,tall)
    a=np.asarray(scene).astype('float32')
    a+=np.random.default_rng(3).normal(0,1.3,(h,w,1)).astype('float32')
    scene=rgb(a)
    label='竖版' if tall else '横版'
    scene.save(out/f'漫游潮卫-雪夜{label}封面.jpg',quality=96,subsampling=0,dpi=(300,300))
    scene.thumbnail((1120,1000),L)
    scene.save(art/('vertical.jpg' if tall else 'wide.jpg'),quality=93)

if __name__=='__main__':
    cover(True)
    cover(False)

