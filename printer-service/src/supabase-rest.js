const apiUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const apiKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

async function request(path, options = {}) {
  const response = await fetch(`${apiUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(20000)
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Supabase HTTP ${response.status}: ${body.slice(0, 700)}`);
  }
  if (!body) return null;
  try { return JSON.parse(body); }
  catch { throw new Error('Resposta inesperada do Supabase (não é JSON válido).'); }
}

export function rpc(functionName, args = {}) {
  return request(`rpc/${encodeURIComponent(functionName)}`, {
    method: 'POST',
    body: JSON.stringify(args)
  });
}

export async function getOrderNumber(orderId) {
  const params = new URLSearchParams({
    select: 'order_number',
    id: `eq.${orderId}`,
    limit: '1'
  });
  const rows = await request(`orders?${params.toString()}`, { method: 'GET' });
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].order_number == null) {
    throw new Error('Não foi possível localizar a numeração do pedido no banco.');
  }
  return rows[0].order_number;
}
