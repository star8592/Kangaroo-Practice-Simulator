#!/usr/bin/env python3
"""Offline exact-sentence Kokoro cache producer. Input is a private JSON list of
approved assigned English strings. No source text is logged or written in receipts.
Output is private, content-addressed, atomic, and independently decodable."""
import argparse,hashlib,json,os,re,subprocess,tempfile
from pathlib import Path
MODEL='hexgrad/Kokoro-82M'
PREFIX=b'kokoro-af_heart-v1\0'
MODEL_SHA='496dba118d1a58f5f3db2efc88dbdc216e0483fc89fe6e47ee1f2c53f18ad1e4'
VOICE_SHA='0ab5709b8ffab19bfd849cd11d98f75b60af7733253ad0d67b12382a102cb4ff'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def key(s):return hashlib.sha256(PREFIX+s.strip().encode()).hexdigest()
def valid(s):return isinstance(s,str) and 1<=len(s.strip())<=350 and bool(re.search(r'[A-Za-z]',s)) and not any(ord(c)<32 or ord(c)==127 for c in s)
def probe(p):
 if not p.is_file() or not 1000<=p.stat().st_size<=1048576:return False
 try:
  d=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=nk=1:nw=1',str(p)],stderr=subprocess.DEVNULL,timeout=10))
  subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(p),'-f','null','-'],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=15)
  return .2<=d<=90
 except (ValueError,subprocess.SubprocessError):return False
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--input',required=True,type=Path);ap.add_argument('--output',required=True,type=Path);a=ap.parse_args()
 os.umask(0o077);a.output.mkdir(parents=True,exist_ok=True)
 rows=json.loads(a.input.read_text());assert isinstance(rows,list) and len(rows)<=5000
 assert all(isinstance(s,str) for s in rows)
 from huggingface_hub import hf_hub_download
 for name,digest in [('kokoro-v1_0.pth',MODEL_SHA),('voices/af_heart.pt',VOICE_SHA)]:assert sha(Path(hf_hub_download(repo_id=MODEL,filename=name,local_files_only=True)))==digest
 import numpy as np,torch,soundfile as sf
 from kokoro import KPipeline
 torch.set_num_threads(2);pipe=None;generated=0;cached=0;failed=0;skipped=0
 for raw in dict.fromkeys(rows):
  if not valid(raw):skipped+=1;continue
  s=raw.strip();k=key(s);dst=a.output/(k+'.mp3')
  if probe(dst):cached+=1;continue
  try:
   if pipe is None:pipe=KPipeline(lang_code='a',repo_id=MODEL,device='cpu')
   chunks=[np.asarray(x[2],dtype=np.float32).reshape(-1) for x in pipe(s,voice='af_heart',speed=.94,split_pattern=r'\n+')]
   if not chunks:raise ValueError('empty')
   x=np.concatenate([np.zeros(2400,dtype=np.float32),*chunks,np.zeros(4200,dtype=np.float32)])
   if not np.isfinite(x).all() or float(np.sqrt(np.mean(x*x)))<.003 or len(x)>90*24000:raise ValueError('signal')
   with tempfile.TemporaryDirectory(dir=a.output) as tmp:
    wav=Path(tmp)/'raw.wav';mp3=Path(tmp)/'clip.mp3';sf.write(wav,x,24000,subtype='PCM_16')
    subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-i',str(wav),'-codec:a','libmp3lame','-b:a','96k','-ar','24000','-ac','1',str(mp3)],check=True,timeout=30)
    if not probe(mp3):raise ValueError('decode')
    mp3.replace(dst)
   generated+=1
  except Exception:failed+=1;print('REFERENCE_GENERATION_FAILED',k,flush=True)
 print(json.dumps({'generated':generated,'cached':cached,'skipped':skipped,'failed':failed,'input':len(rows)}),flush=True)
 return int(failed>0)
if __name__=='__main__':raise SystemExit(main())
