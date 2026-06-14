const express = require('express');
const { handleWebhook } = require('./flows/agent');

function createServer() {
  const app = express();
  app.use(express.json());

  app.get('/health', (_, res) => res.json({ status: 'ok', time: new Date() }));

  // Endpoint que o DataCrazy chama ao receber mensagem nova
  app.post('/webhook', async (req, res) => {
    res.json({ received: true }); // Responde imediatamente para evitar timeout

    try {
      console.log('[Webhook] Payload recebido:', JSON.stringify(req.body, null, 2));
      await handleWebhook(req.body);
    } catch (err) {
      console.error('[Webhook Error]', err.message, err.stack);
    }
  });

  return app;
}

module.exports = { createServer };
