vi.mock('../editor/AiReview.js',()=>({AiReview:()=>null}));
vi.mock('../editor/Processing.js',()=>({Processing:()=>null}));
// @vitest-environment jsdom
import { fireEvent,render,screen,waitFor,cleanup } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
import { createEmptyTimeline,CreateProjectSchema } from '@forgecut/shared';
import { Projects } from './Projects.js';
const {getToken} = vi.hoisted(() => ({getToken:vi.fn(async () => 'test-session-token')}));
vi.mock('../upload/MediaPanel.js',()=>({MediaPanel:()=>null}));
vi.mock('@clerk/react',() => ({useAuth:()=>({getToken})}));
afterEach(() => { cleanup(); location.hash=''; vi.unstubAllGlobals(); });
it('creates a project with the session token and renders the empty editor',async () => {
  const project = {id:'97df24e1-45c4-4fb8-989d-fb94a212602f',title:'First film',timeline:createEmptyTimeline('97df24e1-45c4-4fb8-989d-fb94a212602f',CreateProjectSchema.parse({title:'First film'}))};
  const fetchMock = vi.fn().mockResolvedValueOnce({ok:true,json:async () => []}).mockResolvedValueOnce({ok:true,json:async () => project});
  vi.stubGlobal('fetch',fetchMock);
  render(<Projects />);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  fireEvent.change(screen.getByLabelText('Project name'),{target:{value:'First film'}});
  fireEvent.click(screen.getByRole('button',{name:'Create project'}));
  expect(await screen.findByText('Program monitor')).toBeTruthy();
  expect(screen.getByLabelText('Timeline').textContent).toContain('Empty timeline');
  expect(fetchMock.mock.calls[1][1]).toMatchObject({method:'POST',headers:{Authorization:'Bearer test-session-token'}});
  expect(document.querySelector('video[src]')).toBeNull();
});

it('confirms the named project and removes only that row after a successful delete',async()=>{
  const rows=[{id:'a',title:'hello world'},{id:'b',title:'Keep me'}];
  const fetchMock=vi.fn().mockResolvedValueOnce({ok:true,json:async()=>rows})
    .mockResolvedValueOnce({ok:false,json:async()=>({error:'Delete failed'})})
    .mockResolvedValueOnce({ok:true,json:async()=>({deleted:true})});
  vi.stubGlobal('fetch',fetchMock);
  const confirm=vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
  vi.stubGlobal('confirm',confirm);
  render(<Projects/>);
  const button=await screen.findByRole('button',{name:'Delete hello world'});
  fireEvent.click(button);
  expect(confirm).toHaveBeenCalledWith('Delete hello world? This removes the project, timeline, versions, assets and exports. This cannot be undone.');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toBe('Delete failed');
  fireEvent.click(button);
  await waitFor(()=>expect(screen.queryByRole('button',{name:'hello world'})).toBeNull());
  expect(fetchMock.mock.calls[2]).toMatchObject(['/api/projects/a',{method:'DELETE',headers:{Authorization:'Bearer test-session-token'}}]);
  expect(screen.getByRole('button',{name:'Keep me'})).toBeTruthy();
});

