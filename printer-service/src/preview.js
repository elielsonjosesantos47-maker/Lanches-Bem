import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReceiptPdf } from './receipt.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory = path.resolve(here, '..', 'preview');
const sampleJob = {
  job_id: 'preview-job',
  order_id: 'preview-order',
  order_number: 123456,
  daily_order_number: 1,
  business_date: '2026-12-29',
  customer_name: 'Cliente de demonstração',
  customer_phone: '(82) 99999-0000',
  fulfillment_type: 'delivery',
  delivery_address: 'Rua de demonstração, 100 - Centro',
  notes: 'Sem cebola. Este é apenas um cupom de teste; nenhum pedido será impresso.',
  subtotal: 37.00,
  delivery_fee: 5.00,
  total: 42.00,
  created_at: new Date().toISOString(),
  items: [
    { product_name: 'X-Burger Especial', quantity: 2, unit_price: 15.00, line_total: 30.00 },
    { product_name: 'Refrigerante lata', quantity: 1, unit_price: 7.00, line_total: 7.00 }
  ]
};

const filePath = await createReceiptPdf(sampleJob, { directory: outputDirectory });
console.log(`Cupom de demonstração criado em: ${filePath}`);
console.log('Este comando apenas gera o PDF. Ele NÃO envia nada à impressora.');
