"""A restricted, headless Linux GLES 3 rendering worker for QA only.

No window, HTML, server or browser; accepts the matching command subset from mesa.mjs
over stdin. Loads no external assets. Only run with trusted project inputs.
"""
import ctypes as C
import ctypes.util
import json, sys, struct
from pathlib import Path
from PIL import Image

P, U, I, B, F, S = C.c_void_p, C.c_uint, C.c_int, C.c_ubyte, C.c_float, C.c_char_p
egl = C.CDLL(ctypes.util.find_library('EGL'))
gles = C.CDLL(ctypes.util.find_library('GLESv2'))
w,h=map(int,sys.argv[1:3])
assert 0<w<=4096 and 0<h<=4096
def api(lib,n,returns,*args):
    fn=getattr(lib,n)
    fn.restype,fn.argtypes=returns,args
    return fn
def es(n,t,*a):
    return api(gles,'gl'+n,t,*a)
def displays():
    # EGL_PLATFORM_SURFACELESS_MESA. Pbuffer with RGBA8, depth24 and stencil8.
    display=api(egl,'eglGetPlatformDisplay',P,U,P,P)(0x31DD,None,None)
    assert display and api(egl,'eglInitialize',I,P,P,P)(display,None,None)
    assert api(egl,'eglBindAPI',I,U)(0x30A0)
    for ms in (0,):
        attrs=[0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3025,24,0x3026,8,0x3032,int(ms>0),0x3031,ms,0x3038]
        cfg=P(); count=I()
        if api(egl,'eglChooseConfig',I,P,P,P,I,P)(display,(I*len(attrs))(*attrs),C.byref(cfg),1,C.byref(count)) and count.value: break
    assert count.value
    surface=api(egl,'eglCreatePbufferSurface',P,P,P,P)(display,cfg,(I*5)(0x3057,w,0x3056,h,0x3038))
    ctx=api(egl,'eglCreateContext',P,P,P,P,P)(display,cfg,None,(I*3)(0x3098,3,0x3038))
    assert surface and ctx and api(egl,'eglMakeCurrent',I,P,P,P,P)(display,surface,surface,ctx)
    return 4

samples=displays()
get_error=es('GetError',U)
get_str=es('GetString',S,U)
get_int=es('GetIntegerv',None,U,P)
types=dict(i=I,u=U,f=F,b=B,p=P,t=S,z=C.c_ssize_t)
# A small, fixed dispatch table. Unknown commands are errors.
def reg(spec):
    out={}
    for line in spec.splitlines():
        parts=line.split()
        if not parts:continue
        name=parts[0]
        argtypes=[types[x] for x in parts[1]] if len(parts)>1 else []
        ret=types[parts[2]] if len(parts)>2 else None
        out[name[0].lower()+name[1:]]=es(name,ret,*argtypes)
    return out
ops=reg("""
Enable u
Disable u
Clear u
ClearColor ffff
ColorMask bbbb
DepthMask b
DepthFunc u
StencilMask u
StencilFunc uiu
StencilOp uuu
ClearStencil i
Scissor iiii
Viewport iiii
CullFace u
FrontFace u
LineWidth f
PolygonOffset ff
BlendColor ffff
BlendEquation u
BlendEquationSeparate uu
BlendFunc uu
BlendFuncSeparate uuuu
ActiveTexture u
BindTexture uu
TexParameteri uui
TexParameterf uuf
TexStorage2D uiuii
GenerateMipmap u
PixelStorei ui
CreateShader u u
BindAttribLocation uut
CompileShader u
AttachShader uu
DetachShader uu
LinkProgram u
UseProgram u
DeleteProgram u
DeleteShader u
GetUniformLocation ut i
GetAttribLocation ut i
BindVertexArray u
BindBuffer uu
VertexAttribDivisor uu
EnableVertexAttribArray u
DisableVertexAttribArray u
VertexAttribPointer uiubip
VertexAttribIPointer uiuip
VertexAttrib1f uf
VertexAttrib2f uff
VertexAttrib3f ufff
VertexAttrib4f uffff
BindRenderbuffer uu
BindFramebuffer uu
FramebufferTexture2D uuuui
FramebufferTextureLayer uuuii
FramebufferRenderbuffer uuuu
RenderbufferStorage uuii
RenderbufferStorageMultisample uiuii
BlitFramebuffer iiiiiiiiuu
CheckFramebufferStatus u u
ReadBuffer u
Uniform1i ii
Uniform1ui iu
Uniform1f if
Uniform2f iff
Uniform3f ifff
Uniform4f iffff
Uniform2i iii
Uniform3i iiii
Uniform4i iiiii
DrawElements uiup
DrawArrays uii
DrawElementsInstanced uiupi
DrawArraysInstanced uiii
Finish
Flush
""")
ops['createProgram']=es('CreateProgram',U)
ops['clearDepth']=es('ClearDepthf',None,F)
ops['depthRange']=es('DepthRangef',None,F,F)
ops['texStorage3D']=es('TexStorage3D',None,U,I,U,I,I,I)
getters={}; deleters={}
for k in ('Texture','Buffer','VertexArray','Framebuffer','Renderbuffer'):
    getters['create'+k]=es('Gen'+k+'s',None,I,P)
    deleters['delete'+k]=es('Delete'+k+'s',None,I,P)
for prefix in ('Program','Shader'):
    ops['get'+prefix+'Log']=es('Get'+prefix+'InfoLog',None,U,I,P,P)
    ops['get'+prefix+'Status']=es('Get'+prefix+'iv',None,U,U,P)

# Surfaceless Mesa does not always provide a readable multisampled default
# framebuffer. Use an explicit four-sample RGBA8/D24S8 target instead.
default_fb=U()
getters['createFramebuffer'](1,C.byref(default_fb))
ops['bindFramebuffer'](0x8D40,default_fb.value)
for internal,attachment in [(0x8058,0x8CE0),(0x88F0,0x821A)]:
    rbo=U()
    getters['createRenderbuffer'](1,C.byref(rbo))
    ops['bindRenderbuffer'](0x8D41,rbo.value)
    ops['renderbufferStorageMultisample'](0x8D41,samples,internal,w,h)
    ops['framebufferRenderbuffer'](0x8D40,attachment,0x8D41,rbo.value)
assert ops['checkFramebufferStatus'](0x8D40)==0x8CD5 and not get_error()
ops['bindRenderbuffer'](0x8D41,0)

def values(a,kind=F):
    if isinstance(a,list):return (kind*len(a))(*a)
    assert isinstance(a,bytes)
    return (kind*(len(a)//C.sizeof(kind))).from_buffer_copy(a)

def render_cmd(name,a):
    if name=='metadata':return dict(renderer=get_str(0x1f01).decode(),version=get_str(0x1f02).decode(),samples=samples,width=w,height=h)
    if name=='capture':
        # Resolve the default multisampled surface before reading. Keep
        # renderer binding state unchanged for subsequent passes.
        if samples:
            fb,rb=U(),U()
            getters['createFramebuffer'](1,C.byref(fb))
            getters['createRenderbuffer'](1,C.byref(rb))
            ops['bindRenderbuffer'](0x8D41,rb.value)
            ops['renderbufferStorage'](0x8D41,0x8058,w,h)
            ops['bindFramebuffer'](0x8CA9,fb.value)
            ops['framebufferRenderbuffer'](0x8CA9,0x8CE0,0x8D41,rb.value)
            assert ops['checkFramebufferStatus'](0x8CA9)==0x8cd5
            assert not get_error()
            ops['blitFramebuffer'](0,0,w,h,0,0,w,h,0x4000,0x2600)
            assert not get_error(), 'MSAA resolve failed'
            ops['bindFramebuffer'](0x8CA8,fb.value)
        rgba=(B*(w*h*4))()
        es('ReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1401,rgba)
        if samples:
            ops['bindFramebuffer'](0x8D40,default_fb.value)
            ops['bindRenderbuffer'](0x8D41,0)
            deleters['deleteFramebuffer'](1,C.byref(fb))
            deleters['deleteRenderbuffer'](1,C.byref(rb))
        out=Path(a[0])
        assert out.suffix=='.png'
        # GLES antialiasing resolves transparent silhouettes into premultiplied RGBA.
        # Store PNG with straight alpha. Opaque render pixels are unchanged.
        image=Image.frombytes('RGBa',(w,h),bytes(rgba)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).convert('RGBA')
        if not image.getchannel('A').getbbox():raise RuntimeError('Blank readback')
        image.save(out,compress_level=3)
        return out.stat().st_size
    if name=='getParameter':
        e=a[0]
        if e in (0x1f00,0x1f01,0x1f02,0x8B8C):return get_str(e).decode()
        v=(I*16)()
        get_int(e,v)
        return list(v)[:4] if e in (0x0BA2,0x0C10) else v[0]
    if name=='getShaderPrecisionFormat':
        r=(I*2)(); precision=I()
        es('GetShaderPrecisionFormat',None,U,U,P,P)(*a,r,C.byref(precision))
        return dict(rangeMin=r[0],rangeMax=r[1],precision=precision.value)
    if name in getters:
        v=U()
        getters[name](1,C.byref(v));return v.value
    if name in deleters:
        return deleters[name](1,C.byref(U(a[0] or 0)))
    if name=='shaderSource':
        src=S(a[1].encode())
        return es('ShaderSource',None,U,I,P,P)(a[0],1,C.byref(src),None)
    if name in ('getProgramInfoLog','getShaderInfoLog'):
        b=C.create_string_buffer(65536)
        ops[name.replace('Info','')](a[0],len(b),None,b)
        return b.value.decode(errors='replace')
    if name in ('getProgramParameter','getShaderParameter'):
        v=I()
        ops[name.replace('Parameter','Status')](*a,C.byref(v))
        return v.value
    if name in ('getActiveAttrib','getActiveUniform'):
        b=C.create_string_buffer(4096);sz=I(); typ=U()
        es('G'+name[1:],None,U,U,I,P,P,P,P)(*a,len(b),None,C.byref(sz),C.byref(typ),b)
        return dict(name=b.value.decode(),size=sz.value,type=typ.value)
    if name=='bufferData':
        b=a[1]; n=b if isinstance(b,int) else len(b)
        assert 0<=n<512*1024*1024
        return es('BufferData',None,U,C.c_ssize_t,P,U)(a[0],n,None if isinstance(b,int) else b,a[2])
    if name=='bufferSubData':
        return es('BufferSubData',None,U,C.c_ssize_t,C.c_ssize_t,P)(a[0],a[1],len(a[2]),a[2])
    if name.startswith('uniform') and name.endswith('v'):
        ismat='Matrix' in name
        rank=int(name[13 if ismat else 7])
        kind=F if name.endswith('fv') else (U if name.endswith('uiv') else I)
        data=values(a[-1],kind)
        size=rank*rank if ismat else rank
        assert len(data)%size==0 and 1<=rank<=4
        if ismat:return es('UniformMatrix%dfv'%rank,None,I,I,B,P)(a[0],len(data)//size,a[1],data)
        return es('Uniform%d%s'%(rank,{F:'f',U:'ui',I:'i'}[kind])+'v',None,I,I,P)(a[0],len(data)//size,data)
    if name.startswith('vertexAttrib') and name.endswith('fv'):
        data=values(a[1])
        return es('VertexAttrib%dfv'%len(data),None,U,P)(a[0],data)
    if name=='bindFramebuffer' and a[1] is None:
        a[1]=default_fb.value
    if name=='drawBuffers':
        if a[0]==[0x0405]:a[0]=[0x8ce0]
        data=values(a[0],U)
        return es('DrawBuffers',None,I,P)(len(data),data)
    if name in ('texImage2D','texImage3D','texSubImage2D','texSubImage3D'):
        sig=dict(texImage2D='uiiiiiuup',texImage3D='uiiiiiiuup',texSubImage2D='uiiiiiuup',texSubImage3D='uiiiiiiiuup')[name]
        assert len(a)==len(sig)
        if a[-1] is not None:
            assert isinstance(a[-1],bytes)
            channels={0x1903:1,0x1908:4,0x1907:3,0x8227:2,0x1902:1}.get(a[-3],4)
            width,height=a[4:6] if 'Sub' in name and '2D' in name else a[5:7] if 'Sub' in name else a[3:5]
            depth=1 if '2D' in name else a[7] if 'Sub' in name else a[5]
            assert len(a[-1])>=channels*width*height*depth*{0x1401:1,0x140b:2}.get(a[-2],4)
        return es('T'+name[1:],None,*[types[x] for x in sig])(*a)
    fn=ops[name]
    assert len(a)==len(fn.argtypes),name+str(len(a))
    return fn(*[x.encode() if isinstance(x,str) else 0 if x is None else x for x in a])

def readbuf():
    msg=sys.stdin.buffer.readline()
    if not msg:return
    cmd,a=json.loads(msg)
    for i,arg in enumerate(a):
        if type(arg) is dict:
            n=arg['size']
            assert 0<=n<512*1024*1024
            a[i]=sys.stdin.buffer.read(n)
            assert len(a[i])==n
    return cmd,a
while True:
    try:
        inp=readbuf()
        if not inp:break
        cmd,args=inp
        reply=render_cmd(cmd,args)
        err=get_error()
        if err:raise RuntimeError('GLES error 0x%04x at %s'%(err,cmd))
        msg=json.dumps(dict(value=reply),allow_nan=False).encode()
    except Exception as exc:
        import traceback
        traceback.print_exc(file=sys.stderr)
        msg=json.dumps(dict(error=str(exc))).encode()
    sys.stdout.buffer.write(struct.pack('<I',len(msg))+msg)
    sys.stdout.buffer.flush()
