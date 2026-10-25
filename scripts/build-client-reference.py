#!/usr/bin/env python3
"""Read-only design reference: no JavaScript, forms or cross-origin navigation."""
from html.parser import HTMLParser
from html import escape
from pathlib import Path
import argparse,re,shutil
ROOT=Path(__file__).resolve().parents[1]
PREFIX='/client-reference/rc15/'
class Reference(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=False);self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ['script','iframe','object','embed']:self.skip+=1;return
        if self.skip:return
        attrs=dict(attrs)
        if tag=='link' and (attrs.get('as')=='script' or attrs.get('rel') not in ['stylesheet','icon']):return
        if tag=='meta' and (attrs.get('http-equiv','').lower()=='refresh' or attrs.get('name') in ['robots','googlebot']):return
        clean=[]
        for key,value in attrs.items():
            if key.startswith('on') or key in ['srcdoc','action','formaction','integrity','nonce']:continue
            if key=='href' and tag=='a':value='#'
            if key in ['src','href'] and value:
                if value.startswith('/api/files/'):value=PREFIX+'uploads/'+value.rsplit('/',1)[1]
                elif value.startswith('/') and not value.startswith('//'):value=PREFIX+value.lstrip('/')
                elif value.startswith(('http:','https:','//','javascript:')):continue
            if key=='srcset':continue
            clean.append(key if value is None else key+'="'+escape(value,quote=True)+'"')
        if tag in ['button','input','select','textarea']:clean.append('disabled')
        self.parts.append('<'+tag+(' '+' '.join(clean) if clean else '')+'>')
        if tag=='head':self.parts.append('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; font-src \'self\'; form-action \'none\'; base-uri \'none\'"><meta name="robots" content="noindex,nofollow">')
    def handle_endtag(self,tag):
        if tag in ['script','iframe','object','embed']:
            self.skip=max(0,self.skip-1);return
        if not self.skip:self.parts.append('</'+tag+'>')
    def handle_data(self,data):
        if not self.skip:self.parts.append(data)
    def handle_entityref(self,name):
        if not self.skip:self.parts.append('&'+name+';')
    def handle_charref(self,name):
        if not self.skip:self.parts.append('&#'+name+';')
    def handle_decl(self,decl):self.parts.append('<!'+decl+'>')
def build(source):
    dest=ROOT/'public/client-reference/rc15';shutil.rmtree(dest,ignore_errors=True);dest.mkdir(parents=True)
    parser=Reference();parser.feed((source/'public_html/index.html').read_text());(dest/'index.html').write_text(''.join(parser.parts))
    for rel in ['_next/static/media','images','seed']:
        path=source/'public_html'/rel
        if path.exists():shutil.copytree(path,dest/rel,dirs_exist_ok=True)
    for path in (source/'public_html/_next/static').rglob('*.css'):
        target=dest/path.relative_to(source/'public_html');target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(path,target)
    uploads=source/'almachaab-app/data/uploads'
    if uploads.exists():shutil.copytree(uploads,dest/'uploads')
    for css in dest.rglob('*.css'):
        text=css.read_text();text=re.sub(r'url\((["\']?)/([^/])',lambda m:'url('+m[1]+PREFIX+m[2],text);css.write_text(text)
    print('Built read-only reference from exported PHP frontend.')
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--source',type=Path,required=True);build(p.parse_args().source)
