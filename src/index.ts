// Beacon intake API. Secrets are configured on the Worker, never in Git.
interface Env {
  FORM_ORIGIN: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = { 'Access-Control-Allow-Origin': env.FORM_ORIGIN || '', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key', Vary: 'Origin', 'Cache-Control': 'no-store' };
    const reply = (body: unknown, status: number) => Response.json(body, { status, headers });
    if (!env.FORM_ORIGIN || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply({ error: 'Service configuration is incomplete.' }, 503);
    if (request.headers.get('Origin') && request.headers.get('Origin') !== env.FORM_ORIGIN) return reply({error:'Origin not allowed.'},403);
    if (new URL(request.url).pathname !== '/onboarding') return reply({error:'Not found.'},404);
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (request.method !== 'POST') return reply({error:'Use POST.'},405);
    if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply({error:'Send application/json.'},415);
    const key = request.headers.get('Idempotency-Key');
    if (!key || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)) return reply({error:'A UUID Idempotency-Key is required.'},400);
    // Bound streamed bodies too, rather than trusting Content-Length.
    let payload;
    try {
      const reader=request.body?.getReader(); if(!reader) return reply({error:'Body required.'},400);
      const chunks: Uint8Array[]=[]; let size=0;
      while(true){ const {value,done}=await reader.read(); if(done)break; size+=value.byteLength; if(size>32768){await reader.cancel();return reply({error:'Body too large.'},413);} chunks.push(value); }
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      payload=JSON.parse(new TextDecoder().decode(bytes));
    } catch {return reply({error:'Invalid JSON.'},400);}
    // Allowlist fields; caller cannot set identity links or processing status.
    const p=payload?.profile;
    const valid=(v: unknown,max=100): v is string => typeof v==='string' && v.trim().length>0 && v.trim().length<=max;
    if(payload?.schemaVersion!==1 || !p || !valid(p.firstName)||!valid(p.lastName)||!valid(p.email,254)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())||!valid(p.location?.city)||!valid(p.location?.state)) return reply({error:'Check name, email, city and state.'},400);
    const profile: Record<string,unknown>={firstName:p.firstName.trim(),lastName:p.lastName.trim(),email:p.email.trim(),location:{city:p.location.city.trim(),state:p.location.state.trim()}};
    for(const [field,limit] of Object.entries({lowMovementHobbies:30,activeHobbies:30,musicPreferences:30,favoriteArtists:12,favoriteSportsTeams:30})){
      const list=p[field]??[];
      if(!Array.isArray(list)||list.length>limit||!list.every(v=>valid(v)))return reply({error:`Invalid ${field}.`},400);
      const values=list.map((v:string)=>v.trim());
      if(new Set(values.map((v:string)=>v.toLowerCase())).size!==values.length)return reply({error:`Duplicate ${field}.`},400);
      profile[field]=values;
    }
    // Dependency: backend-only transactional RPC must be installed in Supabase.
    try {
      const response=await fetch(`${env.SUPABASE_URL.replace(/\/$/,'')}/rest/v1/rpc/submit_beacon_onboarding`,{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({p_idempotency_key:key,p_payload:{schemaVersion:1,profile}}),signal:AbortSignal.timeout(15000)});
      if(!response.ok)return reply({error:'Submission unavailable. Retry with the same key.'},503);
      return reply({accepted:true,message:'Profile received. Account setup is pending.'},202);
    }catch{return reply({error:'Submission unavailable. Retry with the same key.'},503);}
  }
};
