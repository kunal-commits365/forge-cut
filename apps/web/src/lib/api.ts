export async function requestApi(path:string, token:string|null, init:RequestInit = {}):Promise<unknown> {
  const response = await fetch(path,{...init,headers:{'Content-Type':'application/json',Authorization:`Bearer ${token || ''}`,...init.headers}});
  if (!response.ok) throw new Error(`Request failed (${response.status}). Please try again.`);
  return response.json();
}

