import { rpc } from './supabase-rest.js';
import { getPrinters, print } from 'pdf-to-printer';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createReceiptPdf } from './receipt.js';

const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PRINTER_NAME'];
for (const name of required) {
  if (!process.env[name] || process.env[name].includes('COLE_A_CHAVE')) {
    console.error(`Configuração obrigatória ausente ou inválida: ${name}. Confira o arquivo .env.`);
    process.exit(1);
  }
}

const pollInterval = Math.max(1000, Number(process.env.POLL_INTERVAL_MS || 3000));
const heartbeatInterval = Math.max(5000, Number(process.env.AGENT_HEARTBEAT_INTERVAL_MS || 15000));
const agentVersion = '1.1.0';
const timeZone = process.env.TIME_ZONE || 'America/Maceio';
const storeName = process.env.STORE_NAME || 'LANCHES BEM';
const printerName = process.env.PRINTER_NAME;
const runtimeDirectory = path.join(os.tmpdir(), 'lanches-bem-printer');
const lockPath = path.join(runtimeDirectory, 'worker.lock');

let stopping = false;
let lockHandle;

function log(level, message) {
  console.log(`[${new Date().toLocaleString('pt-BR', { timeZone })}] [${level}] ${message}`);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function acquireLock() {
  await fs.mkdir(runtimeDirectory, { recursive: true });
  try {
    lockHandle = await fs.open(lockPath, 'wx');
    await lockHandle.writeFile(String(process.pid));
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    let existingPid = 0;
    try { existingPid = Number((await fs.readFile(lockPath, 'utf8')).trim()); } catch { /* arquivo incompleto */ }
    if (existingPid > 0) {
      try {
        process.kill(existingPid, 0);
        throw new Error(`O serviço já parece estar em execução (PID ${existingPid}).`);
      } catch (probeError) {
        if (probeError.message.includes('já parece')) throw probeError;
        if (probeError.code !== 'ESRCH') throw new Error(`Arquivo de bloqueio existente em ${lockPath}. Verifique antes de removê-lo.`);
      }
    }
    await fs.rm(lockPath, { force: true });
    lockHandle = await fs.open(lockPath, 'wx');
    await lockHandle.writeFile(String(process.pid));
  }
}

async function releaseLock() {
  try { await lockHandle?.close(); } catch { /* encerramento */ }
  try { await fs.rm(lockPath, { force: true }); } catch { /* encerramento */ }
}

async function finishJob(jobId, success, errorMessage = null) {
  const data = await rpc('finish_print_job', {
    p_job_id: jobId,
    p_success: success,
    p_error: errorMessage
  });
  if (data !== true) throw new Error('O banco não confirmou a atualização do status da impressão.');
}

let lastHeartbeatAt = 0;
let heartbeatRetryNeeded = true;

async function reportHeartbeat(lastError = null, force = false) {
  if (!force && !heartbeatRetryNeeded && Date.now() - lastHeartbeatAt < heartbeatInterval) return;
  try {
    const confirmed = await rpc('report_printer_service_heartbeat', {
      p_printer_name: printerName,
      p_agent_version: agentVersion,
      p_last_error: lastError
    });
    if (confirmed !== true) throw new Error('O Supabase não confirmou o heartbeat do agente.');
    lastHeartbeatAt = Date.now();
    heartbeatRetryNeeded = false;
  } catch (error) {
    heartbeatRetryNeeded = true;
    log('ERRO', `Falha ao atualizar o monitoramento do agente: ${error.message}`);
  }
}

async function processOneJob() {
  const job = await rpc('claim_print_job');
  if (!job) return false;
  if (!job.job_id || !job.order_id || !Number.isInteger(Number(job.daily_order_number)) || !Array.isArray(job.items)) {
    const message = 'A função claim_print_job retornou dados incompletos; conferir o job no painel antes de qualquer reprocessamento.';
    if (job.job_id) {
      try {
        await finishJob(job.job_id, false, message);
      } catch (finishError) {
        log('CRÍTICO', `Não foi possível marcar como falha o job incompleto ${job.job_id}: ${finishError.message}`);
      }
    }
    throw new Error(message);
  }

  log('INFO', `Pedido retirado da fila: job ${job.job_id}.`);
  let pdfPath;
  let printSucceeded = false;
  let failureMessage = null;

  try {
    pdfPath = await createReceiptPdf(job, {
      directory: runtimeDirectory,
      storeName,
      timeZone
    });

    await print(pdfPath, {
      printer: printerName,
      orientation: 'portrait',
      scale: 'fit',
      monochrome: true,
      silent: true
    });
    printSucceeded = true;
  } catch (error) {
    failureMessage = String(error?.message || error).slice(0, 1000);
  } finally {
    if (pdfPath) {
      try { await fs.rm(pdfPath, { force: true }); } catch { /* limpeza temporária */ }
    }
  }

  try {
    await finishJob(job.job_id, printSucceeded, failureMessage);
  } catch (error) {
    log('CRÍTICO', `Não foi possível confirmar o resultado do job ${job.job_id}: ${error.message}. NÃO reimprima esse pedido sem conferir fisicamente a impressora.`);
    return true;
  }

  if (printSucceeded) log('OK', `Impressão enviada à impressora para o job ${job.job_id}.`);
  else log('ERRO', `Falha na impressão do job ${job.job_id}: ${failureMessage}`);
  return true;
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log('INFO', `Recebido ${signal}. Encerrando após a etapa atual...`);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

await acquireLock();
let installedPrinters;
try {
  installedPrinters = await getPrinters();
} catch (error) {
  await releaseLock();
  throw error;
}
if (!installedPrinters.some(printer => printer.name === printerName)) {
  await releaseLock();
  console.error(`A impressora configurada não foi encontrada no Windows: ${printerName}. Execute npm run printers e corrija PRINTER_NAME no .env.`);
  process.exit(1);
}
log('INFO', `Serviço iniciado. Impressora configurada: ${printerName}.`);
log('INFO', 'A fila é processada em sequência. O serviço não reimprime automaticamente jobs marcados como printing ou failed.');
await reportHeartbeat(null, true);

try {
  while (!stopping) {
    try {
      const processed = await processOneJob();
      await reportHeartbeat();
      if (!processed) await sleep(pollInterval);
    } catch (error) {
      log('ERRO', `Falha ao consultar/processar a fila: ${error.message}`);
      await reportHeartbeat(error.message, true);
      await sleep(Math.max(pollInterval, 5000));
    }
  }
} finally {
  await releaseLock();
}
