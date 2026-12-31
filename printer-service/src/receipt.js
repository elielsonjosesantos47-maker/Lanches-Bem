import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import PDFDocument from 'pdfkit';

const MM_TO_PT = 72 / 25.4;
const PAPER_WIDTH_PT = 58 * MM_TO_PT;
const MARGIN = 21; // Margem conservadora para impressoras térmicas de 58 mm.
const CONTENT_WIDTH = PAPER_WIDTH_PT - MARGIN * 2;

function money(value) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) return 'R$ 0,00';
  return number.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function dateTime(value, timeZone) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return { date: 'Data não informada', time: '--:--' };
  const parts = new Intl.DateTimeFormat('pt-BR', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const part = type => parts.find(item => item.type === type)?.value || '';
  return {
    date: `${part('day')}/${part('month')}/${part('year')}`,
    time: `${part('hour')}:${part('minute')}`
  };
}

function estimateLines(value, maxChars = 30) {
  const words = String(value ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return 1;
  let lines = 1;
  let current = 0;
  for (const word of words) {
    const size = Math.min(word.length, maxChars);
    if (current && current + 1 + size > maxChars) {
      lines += Math.ceil(word.length / maxChars);
      current = size % maxChars;
    } else {
      current += (current ? 1 : 0) + size;
      if (word.length > maxChars) {
        lines += Math.floor((word.length - 1) / maxChars);
        current = word.length % maxChars;
      }
    }
  }
  return lines;
}

function estimatedPageHeight(job) {
  const addressLines = estimateLines(job.delivery_address, 31);
  const notesLines = estimateLines(job.notes, 31);
  const itemLines = (job.items ?? []).reduce((sum, item) => {
    const optionLines = (item.options ?? []).reduce((count, option) => count + estimateLines(option.option_name_snapshot, 31) + 1, 0);
    return sum + estimateLines(item.product_name, 31) + estimateLines(item.variant_name_snapshot, 31) + optionLines + 2;
  }, 0);
  // Reserva espaço extra para os itens empilhados, totais e rodapé
  // evitando que o PDF térmico seja dividido em páginas.
  // Cupom contínuo: usa uma altura ampla para evitar quebra de página
  // em pedidos comuns; o papel térmico avança até o final do conteúdo.
  return Math.max(900, 760 + addressLines * 20 + notesLines * 20 + itemLines * 48);
}

function addRule(doc) {
  const y = doc.y + 3;
  doc.moveTo(MARGIN, y).lineTo(PAPER_WIDTH_PT - MARGIN, y).lineWidth(0.5).stroke();
  doc.y = y + 8;
}

function writeLabelValue(doc, label, value) {
  if (value === undefined || value === null || String(value).trim() === '') return;
  doc.font('Helvetica-Bold').fontSize(8).text(label, MARGIN, doc.y, { continued: true });
  doc.font('Helvetica').fontSize(8).text(String(value), { width: CONTENT_WIDTH });
}

export async function createReceiptPdf(job, options = {}) {
  if (!job?.job_id || !job?.order_id) {
    throw new Error('Dados do pedido incompletos: job_id/order_id ausente.');
  }
  if (!Array.isArray(job.items)) {
    throw new Error('O pedido não contém uma lista válida de itens.');
  }

  const timeZone = options.timeZone || 'America/Maceio';
  const storeName = job.brand_name || options.storeName || 'LANCHES BEM';
  const targetDirectory = options.directory || path.join(os.tmpdir(), 'lanches-bem-printer');
  await fs.promises.mkdir(targetDirectory, { recursive: true });
  const filePath = path.join(targetDirectory, `pedido-${String(job.order_number ?? 'sem-numero')}-${randomUUID()}.pdf`);

  const doc = new PDFDocument({
    autoFirstPage: false,
    compress: true,
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN }
  });
  doc.addPage({ size: [PAPER_WIDTH_PT, estimatedPageHeight(job)], margins: MARGIN });

  const output = fs.createWriteStream(filePath);
  const finished = new Promise((resolve, reject) => {
    output.once('finish', resolve);
    output.once('error', reject);
    doc.once('error', reject);
  });
  doc.pipe(output);

  doc.font('Helvetica-Bold').fontSize(13).text(storeName, MARGIN, doc.y, {
    width: CONTENT_WIDTH,
    align: 'center'
  });
  doc.moveDown(0.15);
  doc.font('Helvetica').fontSize(8).text('COMPROVANTE DE PEDIDO', { width: CONTENT_WIDTH, align: 'center' });
  addRule(doc);

  const orderLabel = Number.isInteger(Number(job.daily_order_number)) && Number(job.daily_order_number) > 0
    ? `PEDIDO Nº ${String(job.daily_order_number).padStart(3, '0')}`
    : 'PEDIDO';
  doc.font('Helvetica-Bold').fontSize(11).text(orderLabel, { width: CONTENT_WIDTH, align: 'center' });
  doc.moveDown(0.35);
  const formattedDateTime = dateTime(job.created_at, timeZone);
  doc.font('Helvetica').fontSize(8).text(`DATA: ${formattedDateTime.date}`, { width: CONTENT_WIDTH, align: 'center' });
  doc.text(`HORÁRIO: ${formattedDateTime.time}`, { width: CONTENT_WIDTH, align: 'center' });
  addRule(doc);

  writeLabelValue(doc, 'CLIENTE: ', job.customer_name);
  writeLabelValue(doc, 'TELEFONE: ', job.customer_phone);
  writeLabelValue(doc, 'MODALIDADE: ', job.fulfillment_type === 'delivery' ? 'ENTREGA' : 'RETIRADA');
  if (job.fulfillment_type === 'delivery') writeLabelValue(doc, 'ENDEREÇO: ', job.delivery_address);
  if (job.notes) writeLabelValue(doc, 'OBSERVAÇÃO: ', job.notes);
  addRule(doc);

  doc.font('Helvetica-Bold').fontSize(8).text('ITENS', MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.25);
  for (const item of job.items) {
    const quantity = Number(item.quantity ?? 0);
    const lineTotal = money(item.line_total);
    const productName = String(item.product_name ?? 'Produto');

    // Cada item ocupa seu próprio bloco vertical para evitar cortes e mistura de colunas.
    doc.font('Helvetica-Bold').fontSize(8).text(productName, MARGIN, doc.y, {
      width: CONTENT_WIDTH,
      lineBreak: true
    });
    if (item.variant_name_snapshot) {
      doc.font('Helvetica').fontSize(7).text('Tamanho: ' + String(item.variant_name_snapshot), MARGIN, doc.y + 1, { width: CONTENT_WIDTH });
    }
    doc.font('Helvetica').fontSize(8).text(
      `${quantity} x ${money(item.unit_price)}`,
      MARGIN,
      doc.y + 1,
      { width: CONTENT_WIDTH }
    );
    for (const option of item.options ?? []) {
      const optionQuantity = Number(option.quantity ?? 0);
      const includedQuantity = Number(option.included_quantity ?? 0);
      const paidQuantity = Math.max(0, optionQuantity - includedQuantity);
      const groupName = String(option.group_name_snapshot ?? 'Adicionais');
      const optionName = String(option.option_name_snapshot ?? 'Opção');
      doc.font('Helvetica-Bold').fontSize(7).text(groupName.toUpperCase(), MARGIN + 5, doc.y + 1, { width: CONTENT_WIDTH - 5 });
      const inclusionLabel = includedQuantity >= optionQuantity ? ' (INCLUÍDO)' : (includedQuantity > 0 ? ' (' + includedQuantity + ' incluído(s))' : '');
      const optionText = '  ' + optionQuantity + 'x ' + optionName + inclusionLabel;
      doc.font('Helvetica').fontSize(7).text(optionText, MARGIN + 5, doc.y + 1, { width: CONTENT_WIDTH - 5 });
      if (paidQuantity > 0) {
        doc.font('Helvetica').fontSize(7).text('Extra: ' + money(option.line_total_snapshot), MARGIN + 8, doc.y + 1, { width: CONTENT_WIDTH - 8 });
      }
    }
    doc.font('Helvetica-Bold').fontSize(8).text(
      `VALOR: ${lineTotal}`,
      MARGIN,
      doc.y + 1,
      { width: CONTENT_WIDTH }
    );
    doc.moveDown(0.35);
  }
  addRule(doc);

  const totalLine = (label, value, bold = false) => {
    const fontSize = bold ? 10 : 8;
    const font = bold ? 'Helvetica-Bold' : 'Helvetica';
    doc.font(font).fontSize(fontSize).text(label, MARGIN, doc.y, {
      width: CONTENT_WIDTH
    });
    doc.font(font).fontSize(fontSize).text(money(value), MARGIN, doc.y + 1, {
      width: CONTENT_WIDTH
    });
    doc.moveDown(0.2);
  };
  totalLine('SUBTOTAL', job.subtotal);
  totalLine('TAXA DE ENTREGA', job.delivery_fee);
  doc.moveDown(0.2);
  totalLine('TOTAL', job.total, true);
  addRule(doc);

  doc.font('Helvetica-Bold').fontSize(8).text('Confira os itens antes de liberar o pedido.', MARGIN, doc.y, {
    width: CONTENT_WIDTH,
    align: 'center'
  });
  doc.moveDown(0.3);
  doc.font('Helvetica').fontSize(7).text('Obrigado pela preferência!', MARGIN, doc.y, {
    width: CONTENT_WIDTH,
    align: 'center'
  });

  doc.end();
  await finished;
  return filePath;
}

export function formatMoneyForTest(value) {
  return money(value);
}
