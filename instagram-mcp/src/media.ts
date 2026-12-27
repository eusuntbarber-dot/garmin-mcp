import type { Env } from "./env";
import { publicOrigin } from "./env";
import { studio } from "./studio";

// Instagram fetches media from a public URL, so files are uploaded here first and served from an
// address nobody can guess. The upload page also turns PNG/HEIC into JPEG, the only format the API takes.

export const MEDIA_TTL_S = 90 * 24 * 3600;
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_VIDEO = 24 * 1024 * 1024; // KV holds at most 25 MiB per value
export const MAX_FILES = 10;

interface Meta {
  type: string;
  expires: number;
}

function sniff(b: Uint8Array): { type: string; ext: string } | undefined {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (String.fromCharCode(...b.slice(4, 8)) === "ftyp") {
    const brand = String.fromCharCode(...b.slice(8, 12));
    if (/^(heic|heix|heif|mif1|msf1|avif)$/.test(brand)) return undefined;
    return brand === "qt  " ? { type: "video/quicktime", ext: "mov" } : { type: "video/mp4", ext: "mp4" };
  }
  return undefined;
}

/** When our own copy of a file disappears, or undefined for a URL that isn't ours or is gone. */
export async function ownMedia(env: Env, origin: string, url: string): Promise<{ own: boolean; expires?: number }> {
  if (!url.startsWith(`${origin}/media/`)) return { own: false };
  const name = url.slice(`${origin}/media/`.length);
  const { metadata, value } = await env.OAUTH_KV.getWithMetadata<Meta>(`media:${name}`, "stream");
  await value?.cancel();
  return { own: true, expires: metadata?.expires };
}

const text = (message: string, status: number) => new Response(message, { status, headers: { "Cache-Control": "no-store" } });

export async function mediaHandler(request: Request, env: Env): Promise<Response | undefined> {
  const url = new URL(request.url);

  const media = url.pathname.match(/^\/media\/([a-f0-9]{64}\.(?:jpg|mp4|mov))$/);
  if (media && (request.method === "GET" || request.method === "HEAD")) {
    const { value, metadata } = await env.OAUTH_KV.getWithMetadata<Meta>(`media:${media[1]}`, "arrayBuffer");
    if (!value || !metadata) return text("Not found", 404);
    return new Response(request.method === "HEAD" ? null : value, {
      headers: {
        "Content-Type": metadata.type,
        "Content-Length": String(value.byteLength),
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    });
  }

  const upload = url.pathname.match(/^\/upload\/([a-f0-9]{64})(?:\/(\d{1,2}))?$/);
  if (!upload) return undefined;
  const id = upload[1]!;
  const session = await studio(env).getUpload(id);
  if (!session || session.expires < Date.now()) return text("This upload link has expired. Ask Claude for a new one.", 404);

  if (upload[2] === undefined) {
    if (request.method !== "GET") return text("Method not allowed", 405);
    const nonce = crypto.randomUUID();
    return new Response(uploadPage(nonce), {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src blob:; connect-src 'self'; frame-ancestors 'none'`,
      },
    });
  }

  const position = Number(upload[2]);
  if (request.method !== "PUT") return text("Method not allowed", 405);
  if (position < 1 || position > MAX_FILES) return text(`Position must be 1 to ${MAX_FILES}`, 400);
  if (Number(request.headers.get("Content-Length") ?? 0) > MAX_VIDEO) return text("Too large: videos up to 24 MB, photos up to 8 MB", 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return text("Only JPEG photos and MP4 or MOV videos", 415);
  const isImage = kind.type === "image/jpeg";
  if (bytes.byteLength > (isImage ? MAX_IMAGE : MAX_VIDEO)) return text("Too large: videos up to 24 MB, photos up to 8 MB", 413);

  const random = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const name = `${random}.${kind.ext}`;
  await env.OAUTH_KV.put(`media:${name}`, bytes, {
    expirationTtl: MEDIA_TTL_S,
    metadata: { type: kind.type, expires: Date.now() + MEDIA_TTL_S * 1000 } satisfies Meta,
  });
  const item = { url: `${publicOrigin(request, env)}/media/${name}`, kind: isImage ? ("image" as const) : ("video" as const) };
  if (!(await studio(env).addFile(id, position, item))) return text("This upload link has expired.", 404);
  return Response.json({ position, ...item });
}

const uploadPage = (nonce: string) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Загрузка для Instagram</title><style>
body{margin:0;background:#111;color:#F4F4F0;font:17px/1.5 system-ui,sans-serif;padding:24px 16px}main{max-width:560px;margin:auto}
h1{font-size:1.5rem;margin:0 0 8px}p{color:#bbb}label,button{display:block;width:100%;box-sizing:border-box;text-align:center;font:inherit;font-weight:700;border:0;border-radius:12px;padding:16px;cursor:pointer;background:#D4FF3A;color:#111;margin:14px 0}
label:focus-within{outline:3px solid #fff}input{position:absolute;opacity:0;width:1px;height:1px}button:disabled{opacity:.45}
ol{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}li{background:#1b1b1b;border-radius:10px;padding:8px;font-size:14px;overflow-wrap:anywhere}img{width:100%;aspect-ratio:4/5;object-fit:cover;border-radius:6px;display:block}
</style></head><body><main><h1>Загрузка для Instagram</h1><p>До ${MAX_FILES} файлов. Порядок: по имени файла. Ничего не публикуется, пока ты не подтвердишь в Claude.</p>
<label>Выбрать фото или видео<input id="f" type="file" accept="image/*,video/mp4,video/quicktime" multiple></label><ol id="l"></ol>
<button id="b" disabled>Загрузить</button><p id="s" role="status"></p></main><script nonce="${nonce}">
const $=i=>document.getElementById(i);let files=[];
$('f').onchange=e=>{files=[...e.target.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
$('l').replaceChildren(...files.map((f,i)=>{const li=document.createElement('li');if(f.type.startsWith('image/')){const m=new Image();m.src=URL.createObjectURL(f);m.alt='';li.append(m)}li.append((i+1)+'. '+f.name);return li}));
const many=files.length>${MAX_FILES};$('b').disabled=!files.length||many;$('s').textContent=many?'Можно не больше ${MAX_FILES} файлов.':''};
async function prepare(f){if(!f.type.startsWith('image/'))return f;const m=await createImageBitmap(f);const k=Math.min(1,1440/m.width);
const c=document.createElement('canvas');c.width=Math.round(m.width*k);c.height=Math.round(m.height*k);const x=c.getContext('2d');x.imageSmoothingQuality='high';x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(m,0,0,c.width,c.height);
return new Promise((r,j)=>c.toBlob(b=>b?r(b):j(Error('Не удалось обработать фото')),'image/jpeg',.95))}
$('b').onclick=async()=>{$('b').disabled=true;$('f').disabled=true;try{for(let i=0;i<files.length;i++){$('s').textContent='Загружаю '+(i+1)+' из '+files.length+'…';
const r=await fetch(location.pathname+'/'+(i+1),{method:'PUT',body:await prepare(files[i])});if(!r.ok)throw Error(files[i].name+': '+await r.text())}
$('s').textContent='Готово. Вернись в Claude и напиши: «загрузил».'}catch(e){$('s').textContent='Ошибка. '+e.message;$('b').disabled=false;$('f').disabled=false}};
</script></body></html>`;
