import { ErpHub, type WorkerEnv } from './ErpDurableObject.ts';

export { ErpHub };

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/ws/sync') {
      const rawStoreId =
        url.pathname === '/ws/sync' || url.pathname === '/api/telegram/webhook'
          ? url.searchParams.get('storeId')
          : request.headers.get('x-store-id');
      const storeId = (rawStoreId || 'default').trim().toLowerCase();
      if (!/^[a-z0-9_-]{6,64}$/.test(storeId)) {
        return new Response(
          JSON.stringify({ ok: false, error: 'ID cửa hàng không hợp lệ' }),
          { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
        );
      }
      const stub = env.ERP_HUB.getByName(storeId);
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
