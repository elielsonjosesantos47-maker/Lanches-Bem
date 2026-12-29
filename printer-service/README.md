# Lanches Bem — Serviço local de impressão

Aplicativo Node.js para Windows que consulta a fila do Supabase pela API REST/RPC, retira um pedido por vez, gera um cupom em PDF de 58 mm e envia o aqruivo para a impressora selecionada no Windows.

## Antes de usar

- Windows 10 ou 11.
- Node.js 22 ou superior.
- Driver da impressora Oasis OIA-8387 instalado e impressora conectada por USB.
- Impressora visível em **Configurações > Bluetooth e dispositivos > Impressoras e scanners**.
- A impressora deve estar configurada no driver para rolo de 58 mm (a área imprimível informada para este modelo é aproximadamente 48 mm).
- Chave `service_role` do Supabase disponível somente no computador que executará este serviço.

## Instalação inicial

1. Abra esta pasta no computador Windows.
2. No terminal, execute `npm install`.
3. Copie `.env.example` para `.env`.
4. No `.env`, preencha `SUPABASE_SERVICE_ROLE_KEY` com a chave secreta `service_role` do projeto Supabase. Não envie a chave por WhatsApp, e-mail ou GitHub.
5. Execute `npm run printers` e copie o nome exato da Oasis apresentado na lista.
6. Cole esse nome em `PRINTER_NAME` no `.env`.
7. Execute `npm run preview`. O programa cria um cupom de demonstração na pasta `preview`; esse comando **não imprime**.
8. Abra o PDF gerado e confirme se a largura e o conteúdo estão corretos. Ajuste o papel no driver do Windows para rolo de 58 mm, se necessário.
9. Somente depois da conferência, execute `npm start` para iniciar o monitoramento da fila.

## Comportamento e segurança

- O serviço chama `claim_print_job()` e `finish_print_job()` pela API REST do Supabase; não consulta diretamente a fila para decidir o que imprimir. Ele consulta apenas `orders.order_number` para identificar o cupom.
- Os jobs são processados sequencialmente, com uma única instância local protegida por arquivo de bloqueio.
- O serviço não tenta recuperar nem reimprimir automaticamente jobs que já estejam como `printing` ou `failed`. Isso evita duplicações silenciosas.
- Se a impressora receber o cupom, mas a confirmação ao banco falhar, confira o papel fisicamente antes de qualquer reprocessamento.
- A chave `service_role` tem privilégios elevados. Mantenha o arquivo `.env` apenas no computador protegido, restrinja o acesso à conta Windows e nunca compartilhe ou versione o arquivo.
- A pasta `.env` está excluída pelo `.gitignore`; o repositório contém somente `.env.example` sem segredo real.

## Situação inicial da fila

Na verificação feita em 28/12/2026, havia 89 jobs `printed`, 1 job `printing` e nenhum `pending`. O job já marcado como `printing` não será retomado por este serviço. Novos pedidos adicionados à fila como `pending` serão processados após o serviço ser iniciado.

## Próximo passo após a instalação

Depois de confirmar que o Windows reconhece a Oasis, que o PDF de demonstração está correto e que um pedido real de teste foi impresso uma única vez, configurar a inicialização automática do serviço no Windows. Essa configuração ainda não está ativa nesta versão.
