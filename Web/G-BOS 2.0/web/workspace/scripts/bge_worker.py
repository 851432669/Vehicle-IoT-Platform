"""Local inference over already authorized candidates. No network or raw text persistence."""
import os, sys, json, hashlib, sqlite3, zipfile
from pathlib import Path
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

os.environ["TOKENIZERS_PARALLELISM"]="false"
opt=ort.SessionOptions()
opt.intra_op_num_threads=int(os.getenv("GBOS2_THREADS","4"))
if os.getenv("LISTEN_FDS"):
    opt.enable_cpu_mem_arena=False
    opt.add_session_config_entry("session.disable_prepacking","1")
opt.inter_op_num_threads=1
opt.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_ALL
def session(name):
    return ort.InferenceSession(name+".onnx",opt,providers=["CPUExecutionProvider"])
enc=session("encoder")
rank=session("rank")
tok=Tokenizer.from_file("tokenizer.json")
tok.enable_truncation(max_length=192)
rt=Tokenizer.from_file("rank.json")
rt.enable_truncation(max_length=256)
with zipfile.ZipFile("sparse.pt") as z:
    w,b=[np.frombuffer(z.read("sparse_linear/data/"+str(i)),dtype="<f2").astype("f") for i in range(2)]
cache=sqlite3.connect(os.getenv("GBOS2_VECTOR_CACHE","index.sqlite"))
cache.execute("CREATE TABLE IF NOT EXISTS vectors(id TEXT PRIMARY KEY,d BLOB,s TEXT)")
revision="v2:"+":".join(str(Path(f).stat().st_mtime_ns) for f in ["encoder.onnx","tokenizer.json","sparse.pt"])
def run(model,rows):
    size=max(map(len,rows))
    ids=np.asarray([r+[1]*(size-len(r)) for r in rows],dtype=np.int64)
    mask=np.asarray([[1]*len(r)+[0]*(size-len(r)) for r in rows],dtype=np.int64)
    args={"input_ids":ids,"attention_mask":mask,"token_type_ids":np.zeros_like(ids)}
    return model.run(None,{x.name:args[x.name] for x in model.get_inputs()})[0]

def encode(rows):
    hidden=run(enc,rows)
    scores=hidden@w+b
    for row,h,values in zip(rows,hidden,scores):
        sparse={}
        for i,x in zip(row,values):
            if i>3 and x>0:sparse[str(i)]=max(sparse.get(str(i),0),float(x))
        yield h[0]/max(np.linalg.norm(h[0]),1e-9),sparse

def index(texts):
    result=[None]*len(texts)
    todo=[]
    for i,t in enumerate(texts):
        key=hashlib.sha256((revision+t).encode()).hexdigest()
        saved=cache.execute("SELECT d,s FROM vectors WHERE id=?",(key,)).fetchone()
        if saved:result[i]=(np.frombuffer(saved[0],dtype="f"),json.loads(saved[1]))
        else:todo.append((tok.encode(t).ids,i,key))
    todo.sort(key=lambda x:len(x[0]))
    for pos in range(0,len(todo),8):
        batch=todo[pos:pos+8]
        for (_,i,key),(dense,sparse) in zip(batch,encode([v[0] for v in batch])):
            result[i]=(dense,sparse)
            cache.execute("INSERT OR REPLACE INTO vectors VALUES (?,?,?)",(key,dense.astype("f").tobytes(),json.dumps(sparse)))
        cache.commit()
    return result

def search(req):
    texts=req["texts"]
    docs=index(texts)
    if not req.get("q"):return {}
    q=req["q"]
    d,s=next(encode([tok.encode(q).ids]))
    dense=[float(v@d) for v,_ in docs]
    sparse=[sum(x.get(k,0)*v for k,v in s.items()) for _,x in docs]
    fused={}
    for values in [req["bm"],dense,sparse]:
        for j,i in enumerate(sorted(range(len(values)),key=values.__getitem__,reverse=True)[:36]):
            if values[i]>0:fused[i]=fused.get(i,0)+1/(30+j)
    ids=sorted(fused,key=fused.get,reverse=True)[:10]
    for i in sorted(range(len(texts)),key=req["bm"].__getitem__,reverse=True)[:3]:
        if req["bm"][i]>0 and i not in ids:ids.append(i)
    pairs=[rt.encode(q,texts[i]).ids for i in ids]
    # Batch similar sequence lengths to avoid padding short questions to the longest passage.
    order=sorted(range(len(pairs)),key=lambda i:len(pairs[i]))
    logits=[0.0]*len(pairs)
    for i in range(0,len(order),4):
        positions=order[i:i+4]
        values=run(rank,[pairs[j] for j in positions]).reshape(-1).tolist()
        for j,value in zip(positions,values,strict=True):
            logits[j]=value
    return {"ids":ids,"scores":logits,"sparse":sum(x>0 for x in sparse)}

import socket as _socket
def serve():
    # systemd owns the private Unix socket. Exit after idle to return model memory.
    listener=_socket.socket(fileno=3)
    listener.settimeout(180)
    while True:
        try:
            conn,_=listener.accept()
        except TimeoutError:
            return
        with conn:
            conn.settimeout(20)
            try:
                with conn.makefile("rb") as stream:
                    line=stream.readline(16*1024*1024)
                    if not line.endswith(b"\n"):continue
                    req=json.loads(line)
                    if len(req["texts"])>12000 or len(req["texts"])!=len(req["bm"]):continue
                    result=search(req)
                    conn.sendall((json.dumps(result,allow_nan=False)+"\n").encode())
            except Exception:
                continue

if __name__=="__main__" and os.getenv("LISTEN_FDS")=="1":
    serve()
elif __name__=="__main__":
    for line in sys.stdin.buffer:
        try:print(json.dumps(search(json.loads(line)),allow_nan=False),flush=True)
        except Exception as err:
            print(type(err).__name__,str(err)[:140],file=sys.stderr,flush=True)
            print("null",flush=True)
