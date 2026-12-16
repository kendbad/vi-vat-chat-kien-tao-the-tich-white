/* Node-only bridge to an off-screen Mesa/GLES3 pbuffer for trusted render tests.
   No DOM, no UI or browser emulation. Each drawing call is executed and checked.
   Not part of web/ and never bundled in the shipping page. */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const GL = {
  RED_INTEGER:36244, RGB_INTEGER:36248, RGBA_INTEGER:36249, RG_INTEGER:33320, R8I:33329, R8UI:33330, R16I:33331, R16UI:33332, R32I:33333, R32UI:33334, RG8I:33335, RG8UI:33336, RG16I:33337, RG16UI:33338, RG32I:33339, RG32UI:33340, RGBA32UI:36208, RGB32UI:36209, RGBA16UI:36214, RGB16UI:36215, RGBA8UI:36220, RGB8UI:36221, RGBA32I:36226, RGB32I:36227, RGBA16I:36232, RGB16I:36233, RGBA8I:36238, RGB8I:36239, LUMINANCE:6409, LUMINANCE_ALPHA:6410, SAMPLER_2D_SHADOW:35682,
  NEVER:512, LESS:513, EQUAL:514, LEQUAL:515, GREATER:516, NOTEQUAL:517, GEQUAL:518, ALWAYS:519,
  ZERO:0, ONE:1, NONE:0, POINTS:0, LINES:1, LINE_LOOP:2, LINE_STRIP:3, TRIANGLES:4, TRIANGLE_STRIP:5,
  BYTE:5120, UNSIGNED_BYTE:5121, SHORT:5122, UNSIGNED_SHORT:5123, INT:5124, UNSIGNED_INT:5125, FLOAT:5126, HALF_FLOAT:5131,
  SRC_COLOR:768, ONE_MINUS_SRC_COLOR:769, SRC_ALPHA:770, ONE_MINUS_SRC_ALPHA:771, DST_ALPHA:772, ONE_MINUS_DST_ALPHA:773,
  DST_COLOR:774, ONE_MINUS_DST_COLOR:775, SRC_ALPHA_SATURATE:776, CONSTANT_COLOR:32769, ONE_MINUS_CONSTANT_COLOR:32770,
  CONSTANT_ALPHA:32771, ONE_MINUS_CONSTANT_ALPHA:32772, FUNC_ADD:32774, MIN:32775, MAX:32776, FUNC_SUBTRACT:32778, FUNC_REVERSE_SUBTRACT:32779,
  POLYGON_OFFSET_FILL:32823, SAMPLE_ALPHA_TO_COVERAGE:32926, SCISSOR_TEST:3089, SCISSOR_BOX:3088, VIEWPORT:2978,
  RENDERER:7937, VENDOR:7936, VERSION:7938, SHADING_LANGUAGE_VERSION:35724, COLOR_BUFFER_BIT:16384, STENCIL_BUFFER_BIT:1024, DEPTH_BUFFER_BIT:256,
  FRONT:1028, BACK:1029, FRONT_AND_BACK:1032, CW:2304, CCW:2305, CULL_FACE:2884, STENCIL_TEST:2960, DEPTH_TEST:2929, BLEND:3042, KEEP:7680,
  MAX_VERTEX_TEXTURE_IMAGE_UNITS:35660, MAX_COMBINED_TEXTURE_IMAGE_UNITS:35661, MAX_TEXTURE_IMAGE_UNITS:34930,
  MAX_TEXTURE_SIZE:3379, MAX_CUBE_MAP_TEXTURE_SIZE:34076, MAX_VERTEX_ATTRIBS:34921, MAX_VERTEX_UNIFORM_VECTORS:36347,
  MAX_VARYING_VECTORS:36348, MAX_FRAGMENT_UNIFORM_VECTORS:36349, MAX_SAMPLES:36183, MAX_UNIFORM_BUFFER_BINDINGS:35375,
  FRAMEBUFFER:36160, RENDERBUFFER:36161, DEPTH_COMPONENT:6402, DEPTH_COMPONENT16:33189, DEPTH_COMPONENT24:33190, DEPTH_COMPONENT32F:36012,
  DEPTH_STENCIL:34041, DEPTH_STENCIL_ATTACHMENT:33306, DEPTH24_STENCIL8:35056, DEPTH32F_STENCIL8:36013,
  DEPTH_ATTACHMENT:36096, COLOR_ATTACHMENT0:36064, FRAMEBUFFER_COMPLETE:36053, READ_FRAMEBUFFER:36008, DRAW_FRAMEBUFFER:36009,
  TEXTURE_2D:3553, TEXTURE_3D:32879, TEXTURE_2D_ARRAY:35866, TEXTURE_CUBE_MAP:34067,
  TEXTURE_CUBE_MAP_POSITIVE_X:34069, TEXTURE_CUBE_MAP_NEGATIVE_Z:34074, TEXTURE0:33984, TEXTURE_MAG_FILTER:10240, TEXTURE_MIN_FILTER:10241,
  TEXTURE_WRAP_S:10242, TEXTURE_WRAP_T:10243, TEXTURE_WRAP_R:32882, CLAMP_TO_EDGE:33071, MIRRORED_REPEAT:33648, REPEAT:10497, NEAREST:9728, LINEAR:9729,
  NEAREST_MIPMAP_NEAREST:9984, LINEAR_MIPMAP_NEAREST:9985, NEAREST_MIPMAP_LINEAR:9986, LINEAR_MIPMAP_LINEAR:9987,
  TEXTURE_COMPARE_MODE:34892, TEXTURE_COMPARE_FUNC:34893, COMPARE_REF_TO_TEXTURE:34894,
  UNPACK_ALIGNMENT:3317, PACK_ALIGNMENT:3333, UNPACK_ROW_LENGTH:3314, UNPACK_SKIP_ROWS:3315, UNPACK_SKIP_PIXELS:3316,
  UNPACK_SKIP_IMAGES:32877, UNPACK_IMAGE_HEIGHT:32878, UNPACK_FLIP_Y_WEBGL:37440, UNPACK_PREMULTIPLY_ALPHA_WEBGL:37441,
  UNPACK_COLORSPACE_CONVERSION_WEBGL:37443, BROWSER_DEFAULT_WEBGL:37444,
  RGBA:6408, RGB:6407, RED:6403, ALPHA:6406, RG:33319, RGBA4:32854, RGBA8:32856, RGB5_A1:32855, R8:33321, RG8:33323,
  SRGB8_ALPHA8:35907, RGBA16F:34842, RGBA32F:34836, R16F:33325, R32F:33326, RG16F:33327, RG32F:33328, RGB9_E5:35901,
  UNSIGNED_INT_24_8:34042, UNSIGNED_INT_5_9_9_9_REV:35902, UNSIGNED_SHORT_4_4_4_4:32819, UNSIGNED_SHORT_5_5_5_1:32820,
  ARRAY_BUFFER:34962, ELEMENT_ARRAY_BUFFER:34963, UNIFORM_BUFFER:35345, STATIC_DRAW:35044, DYNAMIC_DRAW:35048,
  VERTEX_SHADER:35633, FRAGMENT_SHADER:35632, HIGH_FLOAT:36338, MEDIUM_FLOAT:36337, LINK_STATUS:35714, COMPILE_STATUS:35713,
  VALIDATE_STATUS:35715, ACTIVE_UNIFORMS:35718, ACTIVE_ATTRIBUTES:35721, FLOAT_MAT2:35674, FLOAT_MAT3:35675, FLOAT_MAT4:35676,
  COLOR:6144, IMPLEMENTATION_COLOR_READ_FORMAT:35739, IMPLEMENTATION_COLOR_READ_TYPE:35738,
};
export function openMesa(width,height) {
  const worker = spawn('python3',[fileURLToPath(new URL('./mesa_worker.py',import.meta.url)),String(width),String(height)],
    {stdio:['pipe','pipe','inherit'],env:{...process.env,LP_NUM_THREADS:'2',MESA_SHADER_CACHE_DISABLE:'true',LIBGL_ALWAYS_SOFTWARE:'1'}});
  // Only the trusted subprocess's two anonymous pipes, no sockets or external services.
  const [tx,rx]=[worker.stdin,worker.stdout].map(stream=>{stream._handle.setBlocking(true);return stream._handle.fd});
  function write(buf){let n=0;while(n<buf.length)n+=fs.writeSync(tx,buf,n,buf.length-n)}
  function read(count){let n=0,b=Buffer.alloc(count);while(n<count){const k=fs.readSync(rx,b,n,count-n);if(k===0)throw Error('Mesa worker exited');n+=k}return b}
  function call(op,...args) {
    const bins=[], inline=args.map(v=>{
      if (v===undefined || (typeof v==='number'&&!Number.isFinite(v))) throw Error('Invalid argument for '+op+': '+v);
      if (!ArrayBuffer.isView(v))return v;
      bins.push(Buffer.from(v.buffer,v.byteOffset,v.byteLength));return {size:v.byteLength}
    });
    write(Buffer.from(JSON.stringify([op,inline])+'\n'));
    for(const b of bins)write(b);
    const out=JSON.parse(read(read(4).readUInt32LE(0)));
    if(out.error!==undefined)throw Error(op+' '+out.error+' '+JSON.stringify(inline).slice(0,250));
    return op.startsWith("create") ? {tag:op,toJSON:()=>out.value} : out.value;
  }
  const metadata=call('metadata');
  const canvas={width,height,addEventListener(){},removeEventListener(){}};
  const attrs={alpha:true,antialias:metadata.samples>0,depth:true,stencil:true,preserveDrawingBuffer:true,premultipliedAlpha:true};
  const context=new Proxy({...GL,canvas,drawingBufferWidth:width,drawingBufferHeight:height,
    getContextAttributes:()=>attrs,getExtension:()=>null,getSupportedExtensions:()=>[],isContextLost:()=>false,
    getUniformLocation:(program,name)=>{const v=call('getUniformLocation',program,name);return v<0?null:v},
    pixelStorei:(e,v)=>{
      if(e===GL.UNPACK_COLORSPACE_CONVERSION_WEBGL||e===GL.UNPACK_FLIP_Y_WEBGL||e===GL.UNPACK_PREMULTIPLY_ALPHA_WEBGL)return;
      call('pixelStorei',e,v);
    },
    bufferSubData:(target,offset,view,start=0,length=0)=>call('bufferSubData',target,offset,length?view.subarray(start,start+length):view.subarray(start)),
    getShaderSource:()=>{throw Error('Request shader source explicitly on a compile failure')}
  },{get(o,k){
    if(k in o)return o[k];
    if(k==='drawingBufferColorSpace'||k==='unpackColorSpace')return undefined;
    if(typeof k!=='string'||/^[A-Z]/.test(k))throw Error('Unknown GLES constant: '+String(k));
    return o[k]=(...a)=>call(k,...a)
  }});
  const close=()=>{worker.stdin.end();worker.stdout.destroy();worker.kill()};
  return {context,canvas,metadata,capture:path=>call('capture',path),close};
}
