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
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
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

