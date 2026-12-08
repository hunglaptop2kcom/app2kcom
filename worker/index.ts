import { ErpHub, type WorkerEnv } from './ErpDurableObject.ts';

export { ErpHub };

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/ws/sync') {
      const stub = env.ERP_HUB.getByName('default');
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
