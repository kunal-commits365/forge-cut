export async function requestApi(path:string, token:string|null, init:RequestInit = {}):Promise<unknown> {
  const response = await fetch(path,{...init,headers:{'Content-Type':'application/json',Authorization:`Bearer ${token || ''}`,...init.headers}});
  if (!response.ok) { const body=await response.json().catch(()=>null); throw new Error(body?.error || `Request failed (${response.status}). Please try again.`); }
  return response.json();
}

