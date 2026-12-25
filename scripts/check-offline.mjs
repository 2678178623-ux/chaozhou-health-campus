// Check the actual single-file bundle in an isolated DOM without making network requests.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { Window } from 'happy-dom';
import { photos } from './campus-photos.mjs';
const html=await readFile('artifacts/云上校园-离线沙盘.html','utf8');
const [page,raw]=html.split('<script>');
assert.ok(!/\b(?:href|src)=["']\//.test(page));
const code = raw.split('</script>')[0];
const script=new Script(code);
const media=JSON.parse(code.match(/^const __CAMPUS_IMAGES__=(.*?);\n/)[1]);
assert.equal(Object.keys(media).length, photos.length);
for(const path of photos){
  const url=media['/'+path];
  assert.ok(url?.startsWith('data:image/'),path);
  assert.ok(Buffer.from(url.split(',')[1],'base64').equals(await readFile('public/'+path)),path);
}
for(const text of ['falling-snow','shot-snow','下雪','snowCover','snow-toggle']) assert.ok(code.includes(text),text);
const win=new Window({url:'https://offline.invalid/?view=aerial&weather=snow',settings:{
  disableJavaScriptFileLoading:true, disableCSSFileLoading:true,disableIframePageLoading:true, disableComputedStyleRendering:true
}});
try {
  const doc=win.document;
  doc.body.innerHTML='<div id="app"></div>';
  script.runInContext(win);
  const exp=doc.querySelector('.experience');
  assert.equal(exp.dataset.renderMode,'aerial');
  assert.ok(doc.querySelector('#snow-toggle').disabled);
  const ids=Array.from(doc.querySelectorAll('#building-list [data-building]'),e=>e.dataset.building);
  assert.equal(ids.length,28);
  for (const id of ids){
    doc.querySelector('#building-list [data-building="'+id+'"]').click();
    assert.ok(doc.querySelector('.detail-photo img').src.startsWith('data:image/'),id);
  }
  assert.ok([...doc.querySelectorAll('img[src]')].every(el=>el.src.startsWith('data:image/')));
  console.log('PASS standalone HTML: inline script execution, weather controls, fallback, '+ids.length+' location photos, '+photos.length+' byte-identical images.');
} finally { await win.happyDOM.close(); }
